"""Standalone integration checks. Run in a separate Python process."""

import io, os, tempfile, zipfile, time
from fastapi.testclient import TestClient


def run():
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["DB"] = tmp + "/test.db"
        password = os.environ["ADMIN_PASSWORD"] = "test-suite-temporary"
        from backend.app import app
        from backend.database import db

        def account(name):
            client = TestClient(app)
            if name != "admin":
                assert client.post(
                    "/api/access/register", json=dict(name=name, password=password)
                ).is_success
            assert client.post(
                "/api/access/login", json=dict(name=name, password=password)
            ).is_success
            return client

        root, a, b, d = map(account, ["admin", "alice", "bravo", "delta"])

        def ok(resp):
            assert resp.is_success, resp.text
            return resp.json()

        bank = "/api/v1/bank"
        assert a.get(bank).status_code == 403
        fid = ok(root.post("/api/v1/files", files={"file": ("a.txt", b"Hello")}))["id"]
        assert not root.post(
            "/api/v1/files", files={"file": ("x.pdf", b"bad")}
        ).is_success
        item = dict(
            title="Example",
            category="Misc",
            points=120,
            prompt="First",
            answer="42",
            files=[fid],
        )
        key = ok(root.post(bank, json=item))
        assert "answer" not in ok(root.get(bank))[0]
        eid = ok(
            root.post(
                "/api/events",
                json=dict(title="Sample", minimum=2, maximum=2, capacity=4),
            )
        )
        path = f"/api/events/{eid}"

        def post(client, op, **data):
            return client.post(path + "/" + op, json=data)

        transfer = bank + f"/{eid}/transfer"
        data = {"items": [{"id": key, "version": 1}]}
        assert not a.post(transfer, json=data).is_success
        ok(root.post(transfer, json=data))
        assert not root.post(transfer, json=data).is_success
        ok(
            root.post(
                bank,
                json={**item, "prompt": "Second", "id": key, "version": 1, "files": []},
            )
        )
        assert ok(root.get(path))["tasks"][0][3] == "First"
        assert not post(
            root, "edit-question", task=0, **item, filenames=["invalid.pdf"]
        ).is_success
        ok(post(root, "edit-question", task=0, **item, filenames=["renamed.txt"]))
        alias = ok(root.get(path))["materials"]["0"][0]
        assert alias["name"] == "renamed.txt" and alias["id"] != fid
        fid = alias["id"]
        ok(post(root, "phase", value="报名中"))
        assert not post(root, "create", value="Team").is_success
        ok(post(a, "create", value="Team"))
        token = ok(a.get(path))["invite"]
        ok(post(b, "join", value=token))
        assert not post(d, "join", value=token).is_success
        ok(post(a, "apply"))
        ok(post(root, "reject", names=["Team"], value="revise"))
        assert ok(b.get(path))["entries"][0]["note"] == "revise"
        ok(post(a, "apply"))
        ok(post(a, "withdraw"))
        ok(post(a, "apply"))

        def enrollment(client):
            return next(
                e["registrationStatus"]
                for e in ok(client.get("/api/events"))
                if e["id"] == eid
            )

        assert enrollment(b) == "待审核" and enrollment(d) is None
        ok(post(root, "approve", names=["Team"]))
        assert enrollment(a) == enrollment(b) == "已通过"
        assert enrollment(TestClient(app)) is None
        file = f"/api/v1/files/{fid}?event={eid}"
        assert a.get(file).status_code == 403
        ok(post(root, "phase", value="比赛中"))
        assert a.get(file).content == b"Hello"
        assert d.get(file).status_code == 403
        assert not post(d, "submit", task=0, value="42").is_success
        ok(post(b, "submit", task=0, value="42"))
        ok(post(root, "phase", value="已结束"))
        reports = f"/api/v1/reports/{eid}"

        def save(client, state, v, **data):
            return client.post(
                reports, json=dict(task=0, name="Team", version=v, status=state, **data)
            )

        ok(save(b, "草稿", 0, body="method"))
        assert not save(b, "待评审", 1, body="method").is_success
        assert not ok(root.get(reports + "?task=0&name=Team"))
        ok(save(a, "待评审", 1, body="method"))
        assert not save(root, "已退回", 2, note="fix", until=0).is_success
        ok(save(root, "已退回", 2, note="fix", until=int(time.time()) + 3600))
        pdf = ok(
            b.post(
                "/api/v1/files?kind=pdf&event=" + str(eid),
                files={"file": ("report.pdf", b"%PDF-1.4\n%%EOF")},
            )
        )["id"]
        ok(save(b, "草稿", 3, pdf=pdf))
        ok(save(a, "待评审", 4, pdf=pdf))
        ok(save(root, "已通过", 5, note="ok"))
        assert not save(a, "草稿", 6, body="overwrite").is_success
        assert d.get(reports + "?task=0&name=Team").status_code == 403
        assert d.get(f"/api/v1/files/{pdf}?event={eid}").status_code == 403
        assert zipfile.ZipFile(
            io.BytesIO(root.get(reports + "/export").content)
        ).namelist() == ["Q1/Team.pdf"]
        assert ok(a.get(path))["ranks"] == [["Team", 120]]
        eid = ok(
            root.post("/api/events", json=dict(title="Solo", mode="solo", capacity=1))
        )
        path = f"/api/events/{eid}"
        ok(
            root.post(
                bank + f"/{eid}/transfer", json={"items": [{"id": key, "version": 2}]}
            )
        )
        ok(post(root, "phase", value="报名中"))
        ok(post(a, "solo"))
        assert not post(b, "solo").is_success
        ok(post(root, "phase", value="比赛中"))
        assert not ok(a.get(path))["tasks"]
        assert not post(a, "submit", task=0, value="42").is_success
        ok(post(root, "approve", names=["alice"]))
        assert enrollment(a) == "已通过" and enrollment(b) is None
        assert ok(a.get(path))["tasks"][0][3] == "Second"
        ok(post(a, "submit", task=0, value="42"))
        ok(post(root, "phase", value="已结束"))
        reports = f"/api/v1/reports/{eid}"
        with db() as c:
            c.execute("update rules set ended=1 where event=?", (eid,))
        assert not a.post(
            reports,
            json=dict(task=0, name="alice", version=0, status="待评审", body="late"),
        ).is_success
        print("V2 PASS")


if __name__ == "__main__":
    run()
