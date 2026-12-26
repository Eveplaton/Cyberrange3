import os, tempfile
from fastapi.testclient import TestClient


def test_flow():
    with tempfile.TemporaryDirectory() as d:
        os.environ["DB"] = d + "/test.db"
        os.environ["ADMIN_PASSWORD"] = "only-in-test-123"
        from backend import app

        a, b = TestClient(app.app), TestClient(app.app)
        root = TestClient(app.app)

        def post(client, op, **kw):
            path = (
                "events/1" if op in ["phase", "create", "join", "submit"] else "access"
            )
            return client.post(f"/api/{path}/{op}", json=kw)

        def login(client, name):
            assert post(
                client, "login", name=name, password="only-in-test-123"
            ).is_success

        login(root, "admin")
        assert post(a, "create", value="Test").status_code == 403
        for client, name in [(a, "alice"), (b, "bob")]:
            assert post(
                client, "register", name=name, password="only-in-test-123"
            ).is_success
            login(client, name)
        assert post(a, "phase", value="比赛中").status_code == 403
        assert post(b, "assign", name="bob", items=["校赛裁判"]).status_code == 403
        assert post(root, "role", name="TestJudge", items=["event:1"]).is_success
        assert post(root, "assign", name="alice", items=["TestJudge"]).is_success
        assert a.get("/api/events/1").json()["judge"]
        eid = root.post("/api/events", json={"title": "新生赛"}).json()
        path = f"/api/events/{eid}"
        assert a.get(path).status_code == 403
        assert eid not in [e["id"] for e in a.get("/api/events").json()]
        assert not root.post(path + "/phase", json={"value": "报名中"}).is_success
        assert not root.get(path).json()["tasks"]
        assert not root.post(path + "/phase", json={"value": "比赛中"}).is_success
        question = dict(
            title="时间计算", category="运维", prompt="时长？", answer="120", points=150
        )
        assert a.post(path + "/add-question", json=question).status_code == 403
        assert root.post(path + "/add-question", json=question).is_success
        assert root.post(path + "/delete-question", json={"task": 0}).is_success
        assert root.post(path + "/add-question", json=question).is_success
        assert root.post(
            path + "/edit-question",
            json={**question, "answer": "", "points": 200, "task": 1},
        ).is_success
        assert "120" not in str(root.get(path).json()["tasks"])
        assert root.post(path + "/phase", json={"value": "报名中"}).is_success
        assert root.post(path + "/notice", json={"value": "欢迎参赛"}).is_success
        assert a.get(path).json()["notices"][0][0] == "欢迎参赛"
        assert "时长" not in str(a.get(path).json()["tasks"])
        assert a.post(path + "/phase", json={"value": "比赛中"}).status_code == 403
        assert root.post(path + "/edit", json={"title": "新生赛二"}).is_success
        assert a.post(path + "/create", json={"value": "Test"}).is_success
        assert not a.post(path + "/apply", json={}).is_success
        assert b.post(
            path + "/join", json={"value": a.get(path).json()["invite"]}
        ).is_success
        assert not b.post(path + "/apply", json={}).is_success
        assert a.post(path + "/apply", json={}).is_success
        assert root.post(path + "/approve", json={"names": ["Test"]}).is_success
        assert not a.get(path).json()["roster"]
        assert root.get(path).json()["roster"] == [["Test", "alice"], ["Test", "bob"]]
        assert not a.post("/api/events", json={"title": "另一个赛事"}).is_success
        assert post(root, "assign", name="alice", items=[]).is_success
        assert post(a, "phase", value="比赛中").status_code == 403
        assert post(root, "toggle", name="bob").is_success
        assert not b.get("/api/access").json()["user"]
        assert post(root, "toggle", name="bob").is_success
        login(b, "bob")

        def phase(v):
            assert post(root, "phase", value=v).is_success

        def submit(client, i, v):
            return post(client, "submit", task=i, value=v)

        def score():
            return a.get("/api/events/1").json()["ranks"][0][1]

        assert a.get("/api/events").is_success
        assert post(a, "create", value="Test").is_success
        code = a.get("/api/events/1").json()["invite"]
        assert post(b, "join", value=code).is_success
        assert not submit(a, 0, "00:12").is_success
        assert a.post("/api/events/1/apply", json={}).is_success
        phase("比赛中")
        submit(a, 0, "00:12")
        assert not submit(b, 0, "00:12").is_success and score() == 100
        phase("封榜中")
        submit(b, 1, "3")
        assert score() == 100
        assert [row[1] for row in a.get("/api/events/1").json()["trend"]] == [100]
        phase("已结束")
        assert score() == 250 and not submit(a, 2, "89").is_success
        phase("复现中")
        assert submit(a, 2, "89").is_success and score() == 250
        assert a.get(path).json()["ranks"] == [["Test", 0]]
        assert a.get(path).json()["history"] == []
        assert not b.post(path + "/join", json={"value": code}).is_success
        assert root.post(path + "/phase", json={"value": "比赛中"}).is_success
        assert not root.post(path + "/delete-question", json={"task": 1}).is_success
        assert a.post(path + "/submit", json={"task": 1, "value": "120"}).is_success
        assert a.get(path).json()["ranks"] == [["Test", 200]]
        assert score() == 250
        assert [row[1] for row in a.get("/api/events/1").json()["trend"]] == [100, 150]
        assert post(a, "logout").is_success
        assert not a.get("/api/access").json()["user"]
        from unittest.mock import patch

        with patch("backend.schedule.time", return_value=1000) as clock:
            event = root.post(
                "/api/events",
                json=dict(
                    title="定时赛",
                    mode="solo",
                    review="auto",
                    start=1100,
                    freeze=1150,
                    finish=1200,
                ),
            ).json()
            url = f"/api/events/{event}"
            assert root.post(url + "/add-question", json=question).is_success
            assert root.post(url + "/phase", json={"value": "报名中"}).is_success
            assert b.post(url + "/solo", json={"value": "Blue"}).is_success
            assert not b.get(url).json()["tasks"]
            clock.return_value = 1101
            assert b.get(url).json()["phase"] == "比赛中"
            clock.return_value = 1151
            assert b.post(url + "/submit", json={"task": 0, "value": "120"}).is_success
            assert b.get(url).json()["ranks"] == [["bob", 0]]
            clock.return_value = 1200
            assert b.get(url).json()["ranks"] == [["bob", 150]]
            assert b.get(url).json()["phase"] == "已结束"
        print("PASS")


if __name__ == "__main__":
    test_flow()
