"""Run as python -m backend.test_v41. Isolated, no Docker or external host."""
import os
import secrets
import tempfile
from unittest.mock import patch

from fastapi.testclient import TestClient


def run(folder):
    password = secrets.token_urlsafe(24)
    os.environ.update(DB=folder + "/contest.db", ADMIN_PASSWORD=password,
                      LAB_LIMIT="4", CR_HTTPS="0", CR_CAPTCHA="0")
    from .app import app
    from .database import db
    from .live import collect, fingerprint
    from .worker import tick
    from .test_training import Simulator

    def send(client, path, status=200, **body):
        r = client.post("/api/"+path, json=body)
        assert r.status_code == status, (path, r.status_code, r.text[:200])
        return r.json()

    def login(name):
        client = TestClient(app)
        if name != "admin":
            send(client, "access/register", name=name, password=password)
        send(client, "access/login", name=name, password=password)
        return client

    admin = login("admin")
    players = [login("p"+str(i)) for i in range(7)]
    a,b = players[:2]
    question = dict(title="日志题", category="运维", points=150, prompt="核对数量", answer="42")
    engine = Simulator()
    event = send(admin,"events",title="调度验证",mode="solo",review="auto")
    base = f"events/{event}"
    def state(client=admin):
        return client.get("/api/"+base).json()

    def ready():
        return admin.get("/api/"+base+"/readiness").json()["items"]

    def change(value,status=200):
        send(admin,base+"/phase",status,value=value)

    assert a.get("/api/"+base+"/readiness").status_code == 403
    assert any(x["state"]=="block" for x in ready())
    change("报名中",400)
    attachment = admin.post("/api/v1/files",files={"file": ("note.txt",b"sample")}).json()["id"]
    send(admin,base+"/add-question",**question,files=[attachment])
    from .library import storage
    (storage/attachment).write_bytes(b"x")
    change("报名中",400)
    assert any(x["name"]=="附件" and x["state"]=="block" for x in ready())
    (storage/attachment).write_bytes(b"sample")
    assert all(x["state"]!="block" for x in ready())
    for match in [False, True]:
        item = send(admin,"v1/bank",**{**question,"title":f"Log {match}","kind":"logs","answer":""})
        if not match:
            practice = f"environments/0/{item}/start"
            send(admin, f"practice/{item}/publish", online=True,version=1)
        else:
            send(admin, f"v1/bank/{event}/transfer", items=[dict(id=item,version=1)])
    change("报名中",400)
    tick(engine)
    change("报名中")
    for client in players:
        send(client,base+"/solo")
    with db() as c:
        c.execute("update images set enabled=0")
    change("比赛中",400)
    with db() as c:
        c.execute("update images set enabled=1")
    print("PASS: judge permission, attachment, static, image and offline checks")
    send(a,"admin/reservation",403,reserve=2)
    send(admin,"admin/reservation",400,reserve=5)
    send(admin,"admin/reservation",reserve=2)
    for p in players[:4]:
        send(p,practice)
        tick(engine)
    assert len(engine.list())==4
    change("比赛中")
    tick(engine)
    assert len(engine.list())==4
    fifth=send(players[4],practice)
    for p in players[:3]:
        row=p.get("/api/environments").json()["rows"][0]
        send(p,practice.replace("start","close")+"?instance="+str(row["id"]))
    tick(engine)
    tick(engine)
    assert len(engine.list())==2 and fifth["status"]=="queued"
    match_path=f"environments/{event}/1/start"
    send(a,match_path)
    send(b,match_path)
    tick(engine)
    tick(engine)
    assert len(engine.list())==4
    assert admin.get("/api/admin/resources").json()["policy"]["sharedFree"]==0
    print("PASS: 4 slots, no preemption, 2 reserved, match priority")
    send(a,base+"/pause",403,value="test")
    queued = send(players[5],match_path)
    assert queued["status"] == "queued"
    # Two practices already running, so the next waits behind the queued match.
    assert send(players[6],practice)["position"] == 2
    send(admin,base+"/pause",value="维护")
    row = a.get("/api/environments").json()["rows"][0]
    send(a,match_path.replace("start","close")+"?instance="+str(row["id"]))
    tick(engine)
    assert len(engine.list()) == 3 and queued["id"] not in engine.list()
    assert players[6].get("/api/environments").json()["rows"][0]["position"] == 1
    assert next(e for e in a.get("/api/events").json() if e["id"] == event)["pausedAt"]
    send(a,base+"/submit",400,task=0,value="42")
    send(players[6],match_path,400)
    send(admin,base+"/resume",value="继续")
    tick(engine)
    assert queued["id"] in engine.list()
    analytics = f"/api/admin/teaching?event={event}"
    assert a.get("/api/admin/teaching").status_code == 403
    assert admin.get("/api/admin/teaching?days=3").status_code == 400
    assert admin.get(analytics).status_code == 403
    change("封榜中")
    def stamp(client,login):
        return fingerprint(collect(),client.cookies.get("sid"),login,event)
    mine,other=stamp(a,"p0"),stamp(b,"p1")
    send(a,base+"/submit",task=0,value="42")
    assert admin.get(analytics).status_code == 403
    assert stamp(a,"p0")!=mine and stamp(b,"p1")==other
    assert state(a)["myScore"]==150 and state(b)["myScore"]==0
    assert state(a)["trendTasks"] == state(b)["trendTasks"] == state()["trendTasks"] == []
    assert not state(a)["trend"] and not any(r[1] for r in state(a)["ranks"])
    send(a,base+"/submit",400,task=0,value="42")
    change("已结束")
    assert state(b)["ranks"][0]==["p0",150]
    report = admin.get(analytics).json()
    assert report["active"] == report["passed"] == 1 and report["unit"] == "人"
    assert report["questions"][0]["solved"] == 1 and "p0" not in str(report)
    with db() as c:
        c.execute("insert into grants values('analyst','查看教学分析')")
        c.execute("insert into roles values('p0','analyst')")
        c.execute("insert or replace into telemetry values(unixepoch()/60,20,80,65,2)")
        c.execute("insert or replace into telemetry values(unixepoch()/60-1500,50,65,35,3)")
    assert a.get(analytics).status_code == 403
    assert a.get("/api/admin/teaching").status_code == 200
    assert a.get("/api/admin/resources").status_code == 403
    assert [x["active"] for x in admin.get("/api/admin/resources").json()["history"]] == [2]
    assert state(b)["trendTasks"] == [0] == state()["trendTasks"]
    assert TestClient(app).get("/api/"+base).json()["trendTasks"] is None
    sid = b.cookies.get("sid")
    send(b,"access/logout")
    assert fingerprint(collect(),sid,"p1",event) is None
    tick(engine)
    assert admin.get("/api/admin/resources").json()["policy"]["active"]==0
    print("PASS: pause, private freeze updates, no duplicate, settlement and release")
    with patch("backend.schedule.time", return_value=1000) as clock:
        event=send(admin,"events",title="定时验证",mode="solo",start=2300,freeze=2400,finish=2600)
        base=f"events/{event}"
        send(admin,f"v1/bank/{event}/transfer",items=[dict(id=item,version=1)])
        change("报名中")
        from .readiness import capacity
        with db() as c:
            assert capacity(c,1399)["active"]==0 and capacity(c,1400)["active"]==2
            c.execute("update runtime set ready=0")
        clock.return_value=2301
        assert state()["hold"] and state()["phase"]=="报名中"
        assert not state(a)["stopReason"]
        tick(engine)
        send(admin,base+"/edit",title="定时验证",start=2310,freeze=2400,finish=2600)
        clock.return_value=2311
        assert state()["phase"]=="比赛中"
        send(admin,base+"/pause",value="维护")
        clock.return_value=2450
        assert state()["phase"]=="比赛中"
        send(admin,base+"/resume",value="恢复")
        assert state()["freeze"]==2539 and state()["finish"]==2739
        send(admin,base+"/extend",400,value="补时",minutes=181)
        send(admin,base+"/extend",minutes=1,value="补时")
        assert state()["finish"]==2799
        clock.return_value=2540
        assert state()["phase"]=="封榜中"
        clock.return_value=2800
        assert state()["phase"]=="已结束"
    with db(readonly=True) as c:
        assert {"start-held","lab-reserve","pause","resume","extend"} <= {x[0] for x in c.execute("select op from audit")}
    print("PASS: scheduled gate, hold, reconfigure, pause shift, extension and audit")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
