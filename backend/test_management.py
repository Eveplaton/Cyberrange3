import os, tempfile, secrets, json, io, zipfile
from fastapi.testclient import TestClient


def run():
    with tempfile.TemporaryDirectory() as t:
        pw = secrets.token_hex(20)
        os.environ.update(DB=t + "/test.db", ADMIN_PASSWORD=pw)
        from .app import app
        from .database import db
        from .library import storage
        from .inventory import collect

        a, b = TestClient(app), TestClient(app)

        def ok(r):
            assert r.status_code == 200, (r.request.url, r.status_code, r.text[:200])
            return r.json()

        def post(route, **v):
            return ok(a.post("/api/" + route, json=v))

        def get(route):
            return ok(a.get("/api/" + route))

        post("access/login", name="admin", password=pw)
        for op in ["register", "login"]:
            ok(b.post("/api/access/" + op, json=dict(name="reader", password=pw)))
        for route in [
            "admin/images",
            "admin/trash",
            "admin/resources",
            "admin/topology",
            "admin/containers",
        ]:
            assert b.get("/api/" + route).status_code == 403
            get(route)
        base = "/api/v1/bank/"

        def upload(name, raw, token=None):
            return a.post(
                base + "import/" + ("confirm" if token else "preview"),
                headers={"x-batch": token or ""},
                files={"file": (name, raw)},
            )

        for fmt in ["csv", "json", "zip"]:
            raw = a.get(base + "templates/" + fmt).content
            preview = ok(upload("q." + fmt, raw))
            assert len(preview["rows"]) == 1 and not get("v1/bank")
        token = preview["token"]
        ok(upload("q.zip", raw, token))
        assert upload("q.zip", raw, token).status_code == 400
        q = get("v1/bank")[0]
        assert q["state"] == "草稿" and "answer" not in q
        f = q["files"][0]["id"]
        assert a.get("/api/v1/files/" + f).content == b"Cyberrange"
        s = io.BytesIO()
        with zipfile.ZipFile(s, "w") as z:
            z.writestr("../foo", "x")
        assert upload("x.zip", s.getvalue()).status_code == 400
        assert (
            upload(
                "q.json",
                json.dumps(
                    [
                        {
                            "title": "ok",
                            "answer": "a",
                            "category": "Misc",
                            "prompt": "test",
                            "points": 100,
                        },
                        {},
                    ]
                ),
            ).status_code
            == 400
        )
        assert len(get("v1/bank")) == 1 and len(list(storage.iterdir())) == 1
        i = q["id"]
        post(
            "v1/bank",
            id=i,
            version=1,
            title="Test",
            category="Misc",
            prompt="example",
            points=100,
            files=[f],
        )
        post("v1/bank/batch", rows=[dict(id=i, version=2)], action="copy")
        post("v1/bank/" + str(get("v1/bank")[0]["id"]) + "/trash", version=1)
        eid = post("events", title="Original")
        post(f"v1/bank/{eid}/transfer", items=[dict(id=i, version=2)])
        clone = post(f"events/{eid}/duplicate", title="Duplicate")
        assert get(f"events/{clone}")["tasks"]
        assert b.post(base + str(i) + "/trash", json={"version": 2}).status_code == 403
        post(f"v1/bank/{i}/trash", version=2)
        assert a.get("/api/v1/files/" + f).status_code != 200
        assert a.get("/api/v1/files/" + f + "?event=" + str(eid)).status_code == 200
        post(f"events/{eid}/trash", confirm="Original")
        assert a.get("/api/events/" + str(eid)).status_code == 404
        assert a.get("/api/v1/files/" + f + "?event=" + str(eid)).status_code == 404
        for item in get("admin/trash"):
            post("admin/trash/" + str(item["id"]) + "/restore")
        assert get(f"events/{eid}")["tasks"] and get("v1/bank")[-1]["version"] == 2
        assert get("events/1/impact")["members"] == 0
        assert b.post("/api/admin/images/register", json={}).status_code == 403
        assert (
            a.post("/api/admin/images/register", json={"action": "refresh"}).status_code
            == 400
        )
        import platform

        arch = {"x86_64": "amd64", "aarch64": "arm64"}.get(
            platform.machine(), platform.machine()
        )
        collect(lambda *args: f"sha256:123 333 linux {arch}")
        assert all(i["present"] for i in get("admin/images")["images"])
        collect(lambda *args: f"sha256:456 333 linux {arch}")
        assert not any(i["present"] for i in get("admin/images")["images"])
        print("V3.4 PASS")


if __name__ == "__main__":
    run()
