import tempfile, os, secrets
from concurrent.futures import ThreadPoolExecutor
from fastapi.testclient import TestClient


def run():
    with tempfile.TemporaryDirectory() as t:
        pw = secrets.token_hex(18)
        os.environ.update(DB=t + "/tmp.db", ADMIN_PASSWORD=pw)
        from .app import app
        from .database import db

        a, b, d = [TestClient(app) for _ in range(3)]
        path = "/api/events/1"
        for client, name in zip((a, b, d), ("alice", "bravo", "delta")):
            for op in ("register", "login"):
                assert client.post(
                    "/api/access/" + op, json=dict(name=name, password=pw)
                ).is_success

        def send(client, op, value=""):
            return client.post(path + "/" + op, json={"value": value}).status_code

        def codes(client):
            return [i for i in client.get(path).json()["invites"] if i["code"]]

        with db() as c:
            c.execute("update rules set maximum=4 where event=1")
            c.execute("insert into event_options values(1,6,0)")
        assert send(a, "create", "Blue") == 200
        x, y, z = codes(a)
        assert not codes(b) and send(a, "issue") == 400
        assert not a.get("/api/events").json()[0]["tools"]
        assert send(a, "revoke", x["id"]) == 200 and send(b, "join", x["code"]) == 400
        with db() as c:
            c.execute("update invites set expires=1 where id=?", (y["id"],))
        assert send(d, "join", y["code"]) == 400
        assert send(a, "issue") == 200 and len(codes(a)) == 3
        with ThreadPoolExecutor(2) as pool:
            outcomes = list(
                pool.map(lambda client: send(client, "join", z["code"]), (b, d))
            )
        assert sorted(outcomes) == [200, 400]
        winner, other = (b, d) if outcomes[0] == 200 else (d, b)
        assert not codes(winner) and send(winner, "issue") == 403
        old = codes(a)[0]["code"]
        assert send(a, "apply") == 200 and not codes(a)
        assert send(other, "join", old) == 400 and send(winner, "leave") == 400
        assert send(a, "withdraw") == 200 and send(other, "join", old) == 400
        assert send(a, "issue") == 200 and len(codes(a)) == 2
        who = winner.get("/api/access").json()["user"]
        assert send(a, "transfer-captain", who) == 200 and not codes(a)
        assert send(winner, "disband") == 200
        with db() as c:
            assert not c.execute("select 1 from invites").fetchone()
            assert not c.execute(
                "select 1 from audit where target like ?", ("%" + old + "%",)
            ).fetchone()
        print("Invite race, expiry, capacity, locks, transfer PASS")


if __name__ == "__main__":
    run()
