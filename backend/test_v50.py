"""Local scheduler tests with isolated inventory per engine."""
import os
import secrets
import tempfile
from fastapi.testclient import TestClient
from .test_training import Simulator


class Satellite(Simulator):
    connected = True

    def list(self):
        if not self.connected:
            raise OSError("node not reachable")
        return super().list()


def run(folder):
    password = secrets.token_urlsafe(24)
    os.environ.update(DB=folder+"/test.db", ADMIN_PASSWORD=password, LAB_LIMIT="4",
                      CR_CAPTCHA="0", CR_HTTPS="0")
    from .app import app
    from .database import db
    from .worker import tick, choose_node

    def post(client, path, **data):
        response = client.post("/api/"+path, json=data)
        assert response.is_success, (path, response.text)
        return response.json()

    def login(name):
        client = TestClient(app)
        if name != "admin":
            post(client, "access/register", name=name, password=password)
        post(client, "access/login", name=name, password=password)
        return client

    admin = login("admin")
    users = [login("node"+str(i)) for i in range(5)]
    q = dict(title="Test logs", category="日志", points=100, prompt="test",kind="logs",answer="")
    item = post(admin,"v1/bank",**q)
    post(admin,f"practice/{item}/publish",online=True,version=1)
    local, remote = Simulator(), Satellite()
    peers = {"east":(remote,1)}
    tick(local, peers)
    route = f"environments/0/{item}/"
    ids = [post(user, route+"start")["id"] for user in users]
    tick(local, peers)
    with db(readonly=True) as c:
        inventory = {"local":{}, "east":{}}
        assert choose_node(c, inventory, {}, "cards") == "local"
        assert choose_node(c, inventory, {"east":set()}, "logs") == "local"
    tick(local, peers)
    assert ids[1] in remote.list() and ids[0] in local.list()
    assert users[0].post("/api/admin/node-drain",json={"name":"east","drain":True}).status_code == 403
    post(admin,"admin/node-drain",name="east",drain=True)
    tick(local, peers)
    assert ids[1] in remote.list() and ids[2] in local.list()
    remote.connected = False
    post(users[1],route+"close?instance="+str(ids[1]))
    tick(local, peers)
    tick(local, peers)
    data = admin.get("/api/admin/resources").json()
    assert not data["nodes"][1]["online"] and data["nodes"][1]["occupied"] == 1
    assert len(local.list()) == 3 and ids[4] not in local.list()
    remote.connected = True
    tick(local,peers)
    assert not remote.list() and ids[4] in local.list()
    post(admin,"admin/node-drain",name="east",drain=False)
    post(users[0],route+"close?instance="+str(ids[0]))
    post(users[1],route+"start")
    tick(local,peers)
    assert len(remote.list()) == 1 and len(local.list()) == 3
    from unittest.mock import patch
    rid = next(iter(remote.list()))
    post(users[1],route+"close?instance="+str(rid))
    tick(local,peers)
    lost = post(users[1],route+"start")["id"]
    def lost_reply(i, kind):
        remote.active[i] = "running"
        remote.connected = False
        raise OSError("lost launch acknowledgement")
    with patch.object(remote,"start",side_effect=lost_reply), patch("backend.worker.logging.exception"):
        tick(local, peers)
    tick(local, peers)
    assert lost in remote.active and len(local.list()) == 3
    remote.connected = True
    tick(local,peers)
    assert lost not in remote.active
    with db(readonly=True) as c:
        assert c.execute("select status from labs where id=?", (lost,)).fetchone()[0] == "failed"
    event=post(admin,"events",title="Solo match",mode="solo",review="auto")
    base=f"events/{event}"
    post(admin,base+"/add-question",title="Demo",category="运维",points=50,prompt="题目",answer="42")
    post(admin,base+"/phase",value="报名中")
    post(users[0],base+"/solo")
    post(admin,base+"/phase",value="比赛中")
    assert users[0].post(f"/api/practice/{item}/coach",json={"step":1,"version":1}).status_code == 403
    print("PASS: placement, pin and web constraints, capacity, drain, disconnect, recovery, coach lock")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
