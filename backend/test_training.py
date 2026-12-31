"""Isolated V3 checks. Use --docker on an idle Linux test host with the lesson image."""

import json, os, sys, tempfile, time, threading, secrets
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
from fastapi.testclient import TestClient
from .lesson import Handler, HTTPServer, generate, serve, APPS


class Simulator:
    def __init__(self):
        self.active = {}

    def list(self):
        return self.active.copy()

    def start(self, i, kind):
        self.active[i] = "running"
        return generate(kind)

    def remove(self, i):
        del self.active[i]


def http_check():
    for kind in APPS:
        with HTTPServer(("127.0.0.1", 0), Handler) as server:
            thread = threading.Thread(
                target=serve, args=(server, generate(kind)), daemon=True
            )
            thread.start()
            try:
                with urlopen(
                    f"http://127.0.0.1:{server.server_port}/exercise", timeout=3
                ) as f:
                    data = json.load(f)
                    assert data["text"] and len(data["digest"]) == 64
            finally:
                server.shutdown()
                thread.join()


def run(folder):
    os.environ["DB"] = os.path.join(folder, "test.db")
    password = os.environ["ADMIN_PASSWORD"] = secrets.token_hex(16)
    from .app import app
    from .database import db
    from .worker import Docker, tick, LIMIT

    def ok(resp):
        assert resp.is_success, (resp.request.url, resp.text)
        return resp.json()

    def post(client, path, **data):
        return ok(client.post("/api/" + path, json=data))

    def get(client, path):
        return ok(client.get("/api/" + path))

    def user(name):
        client = TestClient(app)
        if name != "admin":
            post(client, "access/register", name=name, password=password)
        post(client, "access/login", name=name, password=password)
        return client

    root, a, b, outsider = map(user, ["admin", "red", "blue", "guest3"])
    with db() as c:
        pool = c.execute("select pool from runtime").fetchone()[0]
    real = "--docker" in sys.argv
    engine = Docker(pool) if real else Simulator()
    bank = "v1/bank"
    item = dict(
        title="Practice", category="Demo", points=100, prompt="test", answer="hidden"
    )
    f = ok(root.post("/api/v1/files", files={"file": ("note.txt", b"sample")}))["id"]
    p = post(root, bank, **item, files=[f])
    base = f"practice/{p}"
    file = f"/api/{base}/files/{f}"
    assert a.get(file).status_code == 403 and get(a, "practice") == []
    assert (
        a.post(
            "/api/" + base + "/publish", json={"online": True, "version": 1}
        ).status_code
        == 403
    )
    post(root, base + "/publish", online=True, version=1)
    assert a.get(file).content == b"sample"
    assert "hidden" not in str(get(a, base))
    post(root, bank, **{**item, "prompt": "second", "version": 1, "id": p})
    assert get(a, base)["prompt"] == "test"
    post(a, base + "/favorite", saved=True)
    assert post(a, base + "/submit", version=1, value="hidden")
    assert TestClient(app).get("/api/growth").status_code == 403
    profile = get(a, "growth")
    assert len(profile["activity"]) == 112 and profile["activity"][-1][1] == 1
    assert profile["streak"] == 1 and profile["tasks"][0]["passed"] == 1
    assert "hidden" not in str(profile) and profile["tasks"][0]["saved"]
    assert get(b, "growth")["tasks"][0]["passed"] is None
    assert get(b, "growth")["streak"] == 0
    with db() as c:
        c.executemany(
            """insert into trials(login,item,version,correct,at)
               values('guest3',?,1,0,unixepoch()-86400*?)""",
            [(p, n) for n in (0, 0, 1, 3, 111, 112)],
        )
    history = get(outsider, "growth")
    assert history["streak"] == 2 and history["activity"][0][1] == 1
    assert history["activity"][-1][1] == 2 and sum(v for _, v in history["activity"]) == 5
    assert history["tasks"][0]["passed"] == 0
    assert history["recommendations"][0]["id"] == p
    assert not profile["recommendations"]
    coach = base + "/coach"
    tip = post(outsider, coach, version=1, step=1)
    assert "hidden" not in str(tip) and tip["stage"] == "多次尝试"
    assert TestClient(app).post("/api/"+coach,json={"version":1,"step":1}).status_code == 403
    from unittest.mock import patch, Mock
    response = Mock()
    response.json.return_value = {"response":"从已知条件出发，想一想哪些信息可以用来验证你的结论？"}
    with patch.dict(os.environ, CR_COACH_MODEL="test"), patch("backend.coach.httpx.post",return_value=response) as model:
        assert post(a, coach, version=1, step=2, ai=True)["advice"]
        assert "hidden" not in str(model.call_args) and "Practice" not in str(model.call_args)
        import httpx
        model.side_effect = httpx.ConnectError("offline")
        assert not post(a, coach, version=1, step=3, ai=True)["advice"]
    report = get(root,"admin/teaching?days=7")
    assert report["active"] == 2 and report["passed"] == 1
    assert report["questions"][0]["attempts"] == 5
    assert report["questions"][0]["solved"] == 1
    assert "hidden" not in str(report) and "guest3" not in str(report)
    assert get(a, "growth")["activity"][-1][1] == 1
    assert get(a, "practice")[0]["saved"] and get(b, "practice")[0]["count"] == 1
    post(root, base + "/publish", online=False, version=2)
    assert a.get(file).status_code == 403
    assert get(a, "growth")["tasks"] == [] and get(a, "growth")["streak"] == 1
    post(root, base + "/publish", online=True, version=2)
    assert get(a, "growth")["tasks"][0]["passed"] is None
    post(root, base + "/publish", online=False, version=2)
    eid = post(root, "events", title="Class", review="auto")
    event = f"events/{eid}"
    transfer = f"v1/bank/{eid}/transfer"
    assert not root.post(
        "/api/" + transfer, json={"items": [dict(id=p, version=2)]}
    ).is_success
    ids = []
    for kind in APPS:
        i = post(root, bank, **{**item, "title": kind, "kind": kind, "answer": ""})
        ids.append(i)
        post(root, f"practice/{i}/publish", online=True, version=1)
    k = post(root, bank, **{**item, "kind": "logs", "title": "Event"})
    post(root, transfer, items=[dict(id=k, version=1)])
    assert not root.post(
        f"/api/practice/{k}/publish", json={"version": 1, "online": True}
    ).is_success
    tick(engine)  # Preflight requires the same ready worker as a real match.
    post(root, event + "/phase", value="报名中")
    post(a, event + "/create", value="Group")
    post(b, event + "/join", value=get(a, event)["invite"])
    post(a, event + "/apply")
    env = f"environments/{eid}/0"
    assert a.get("/api/" + env).status_code == 403
    post(root, event + "/phase", value="比赛中")
    assert outsider.get("/api/" + env).status_code == 403
    assert a.get("/api/admin/environments").status_code == 403
    with db() as c:
        c.execute("update runtime set ready=0")  # Worker went offline after kickoff.
    assert not a.post("/api/" + env + "/start").is_success
    try:
        tick(engine)
        practice = "environments/0/" + str(ids[0])
        post(outsider, practice + "/start")
        with ThreadPoolExecutor(2) as pool2:
            launches = list(pool2.map(lambda x: post(x, env + "/start"), [a, b]))
        assert launches[0]["id"] == launches[1]["id"]
        tick(engine)
        lab = get(b, env)
        assert lab["status"] == "running" and "digest" not in lab
        assert get(outsider, practice)["status"] == "queued"
        for player in (a, b):
            mine = get(player, "environments")["rows"]
            assert (
                len(mine) == 1
                and mine[0]["id"] == lab["id"]
                and mine[0]["team"] == "Group"
            )
            assert not set(mine[0]) & {"material", "digest", "owner"}
        assert TestClient(app).get("/api/environments").status_code == 403
        assert get(outsider, "environments")["rows"][0]["position"] == 1
        assert not get(root, "environments")["rows"]
        assert a.post("/api/" + env + "/close?instance=9999999").status_code == 400
        post(a, env + "/renew")
        post(b, env + "/renew")
        assert not a.post("/api/" + env + "/renew").is_success
        answer = str(sum(s.endswith("ERROR") for s in lab["material"].splitlines()))
        post(b, event + "/submit", task=0, value=answer)
        assert get(a, event)["ranks"][0][1] == 100
        tick(engine)
        lab = get(outsider, practice)
        assert lab["status"] == "running"
        assert "material" not in get(a, practice)
        answer = str(sum(s.endswith("ERROR") for s in lab["material"].splitlines()))
        assert post(outsider, f"practice/{ids[0]}/submit", version=1, value=answer)
        tick(engine)
        assert not engine.list()
        post(root, event + "/phase", value="已结束")
        solo = post(root, "events", mode="solo", review="auto", title="Solo")
        post(root, f"v1/bank/{solo}/transfer", items=[dict(id=k, version=1)])
        post(root, f"events/{solo}/phase", value="报名中")
        post(a, f"events/{solo}/solo")
        post(root, f"events/{solo}/phase", value="比赛中")
        post(a, f"environments/{solo}/0/start")
        tick(engine)
        assert get(a, "environments")["rows"][0]["team"] is None
        post(root, f"events/{solo}/phase", value="已结束")
        assert not get(a, "environments")["rows"]
        tick(engine)
        assert not engine.list()
        post(root, f"events/{solo}/phase", value="复现中")
        post(a, f"environments/{solo}/0/start")
        tick(engine)
        with db() as c:
            c.execute("update labs set expires=1 where status='running'")
        assert not get(a, "environments")["rows"]
        tick(engine)
        assert not engine.list()
        # Create sessions directly in an isolated DB so login hashing isn't measured as scheduler load.
        clients = []
        with db() as c:
            for n in range(48):
                u = f"client{n}"
                sid = secrets.token_hex(16)
                c.execute(
                    "insert into users(login,password) select ?,password from users where login='red'",
                    (u,),
                )
                c.execute("insert into sessions values(?,?,unixepoch()+600)", (sid, u))
                client = TestClient(app)
                client.cookies.set("sid", sid)
                clients.append(client)

        def request(i):
            start = time.monotonic()
            client = clients[i]
            get(client, "practice")
            get(client, event)
            post(client, f"environments/0/{ids[i % 3]}/start")
            return time.monotonic() - start

        with ThreadPoolExecutor(12) as pool2:
            durations = list(pool2.map(request, range(48)))
        for _ in range(LIMIT + 1):
            tick(engine)
        board = get(root, "admin/environments")
        assert len(engine.list()) == LIMIT
        assert sum(x["status"] == "queued" for x in board["rows"]) == 48 - LIMIT
        print(
            "Docker" if real else "Simulator",
            f"48 users, {LIMIT} active, {48 - LIMIT} queued; p95 batch ms",
            round(sorted(durations)[45] * 1000),
        )
        if real:
            print("Docker memory/CPU", engine.stats())
        with ThreadPoolExecutor(12) as pool2:
            list(pool2.map(request, range(48)))
        for row in board["rows"]:
            post(root, f"admin/environments/{row['id']}/close")
        tick(engine)
        assert not engine.list()
        print("Training PASS")
    finally:
        for i in engine.list():
            engine.remove(i)


if __name__ == "__main__":
    http_check()
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
