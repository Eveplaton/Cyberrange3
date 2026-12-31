"""python -m backend.test_rehearsal -- isolated loopback HTTP, SSE and SQLite.

Real routes and scheduler, simulated Docker engine. No production configuration.
"""
import asyncio
import json
import math
import os
import secrets
import socket
import tempfile
import time
from collections import defaultdict
from contextlib import AsyncExitStack

import httpx
import uvicorn

N = 50


def stats(values):
    v = sorted(values)
    return {"count":len(v), **{f"p{p}_ms":round(1000*v[math.ceil(len(v)*p/100)-1],1)
                              for p in (50,95,100)}}


async def run(folder):
    password = secrets.token_urlsafe(24)
    os.environ.update(DB=folder+"/trial.db", ADMIN_PASSWORD=password, LAB_LIMIT="4",
                      CR_HTTPS="0", CR_CAPTCHA="0")
    from .app import app
    from .test_training import Simulator
    from .worker import tick, LIMIT
    from .database import db
    assert LIMIT==4
    engine=Simulator()
    times=defaultdict(list)
    now=time.perf_counter

    async with AsyncExitStack() as stack:
        sock=stack.enter_context(socket.socket())
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1]
        server=uvicorn.Server(uvicorn.Config(app, log_level="error", timeout_graceful_shutdown=3))
        runner=asyncio.create_task(server.serve(sockets=[sock]))
        while not server.started:
            if runner.done():
                await runner
                raise RuntimeError("test server stopped")
            await asyncio.sleep(.02)

        async def stop():
            server.should_exit=True
            await runner
        stack.push_async_callback(stop)

        async def client():
            return await stack.enter_async_context(httpx.AsyncClient(
                base_url=f"http://127.0.0.1:{port}/api/", trust_env=False, timeout=25))

        admin=await client()
        users=[await client() for _ in range(N)]
        # Fixtures omit the password hashing stage; the contest signup still uses HTTP.
        with db() as c:
            for i,user in enumerate(users):
                login=f"player{i:02}"
                token=secrets.token_urlsafe(32)
                c.execute("insert into users(login,password) select ?,password from users where login='admin'",(login,))
                c.execute("insert into sessions values(?,?,unixepoch()+900)",(token,login))
                user.cookies.set("sid", token)
        async def request(user,path,body=None,label=None):
            t=now()
            response=await (user.get(path) if body is None else user.post(path,json=body))
            assert response.status_code==200,(path,response.status_code,response.text[:160])
            if label:
                times[label].append(now()-t)
            return response.json()

        async def batch(label,path,body=None):
            return await asyncio.gather(*(request(u,path,body,label) for u in users))

        await request(admin,"access/login",dict(name="admin",password=password))
        event=await request(admin,"events",dict(title="V4.1 校园模拟赛",mode="solo",capacity=50,review="auto"))
        base=f"events/{event}"
        lab=f"environments/{event}/2"
        q=dict(title="静态练习",category="运维",prompt="查阅样本",points=100,answer="42")
        for i in range(2):
            await request(admin,base+"/add-question",{**q,"title":f"静态题 {i+1}"})
        item=await request(admin,"v1/bank",{**q,"title":"日志分析","kind":"logs","answer":""})
        await request(admin,f"v1/bank/{event}/transfer",dict(items=[dict(id=item,version=1)]))
        tick(engine)
        async def phase(v):
            await request(admin,base+"/phase",dict(value=v))
        await phase("报名中")
        await batch("enroll",base+"/solo",{})
        assert len((await request(admin,base))["ranks"])==N
        await phase("比赛中")
        ready=[asyncio.Event() for _ in users]
        notified=[asyncio.Event() for _ in users]
        alerts=[0.0]*N
        lab_alerts=set()
        async def listen(i,u):
            async with u.stream("GET","live",params={"event":event}) as s:
                assert s.status_code==200 and "text/event-stream" in s.headers["content-type"]
                async for line in s.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    assert line[6:] in ("heartbeat","ready","match","summary","labs"), line
                    if line=="data: ready":
                        ready[i].set()
                    if line=="data: labs":
                        lab_alerts.add(i)
                    if line=="data: match" and not notified[i].is_set():
                        alerts[i]=now()
                        notified[i].set()
        listeners=[asyncio.create_task(listen(i,u)) for i,u in enumerate(users)]
        async def cancel():
            for t in listeners:
                t.cancel()
            await asyncio.gather(*listeners,return_exceptions=True)
        stack.push_async_callback(cancel)

        async def wait_all(flags):
            await asyncio.wait_for(asyncio.gather(*(e.wait() for e in flags)),12)
        await wait_all(ready)
        before=now()
        await request(admin,base+"/notice",{"value":"开赛公告"})
        await wait_all(notified)
        times["notice_signal"]=[v-before for v in alerts]
        assert all(x["notices"][0][0]=="开赛公告" for x in await batch("detail",base))
        await batch("submit",base+"/submit",dict(task=0,value="42"))
        await phase("封榜中")
        await batch("frozen_submit",base+"/submit",dict(task=1,value="42"))
        for details in await batch("frozen_detail",base):
            assert details["trendTasks"] == [0] * N
            assert details["myScore"]==200 and len(details["trend"])==N
            assert all(x[1]==100 for x in details["ranks"])
        tick(engine)
        requested={}
        async def apply(i,u):
            t=now()
            row=await request(u,lab+"/start",{},"apply")
            requested[row["id"]]=(i,t)
        await asyncio.gather(*(apply(i,u) for i,u in enumerate(users)))
        assert len(requested)==N
        print("50 players, 50 SSE connections, public 100 / private 200 verified",flush=True)
        peak=0
        started=set()
        # One scheduler tick per second. Release each group when all its slots are ready.
        for n in range(N):
            await asyncio.to_thread(tick,engine)
            active=set(engine.list())
            peak=max(peak,len(active))
            new=active-started
            assert len(active)<=4 and len(new)==1
            lid=new.pop()
            started.add(lid)
            i,t=requested[lid]
            times["requested_to_ready"].append(now()-t)
            if n==3:
                with db(readonly=True) as c:
                    assert c.execute("select count(*) from labs where status='queued'").fetchone()[0]==46
                print("first wave: 4 running / 46 queued",flush=True)
            if len(active)==4 or n==N-1:
                await asyncio.gather(*(request(users[requested[lid][0]],lab+"/close?instance="+str(lid),{},"close") for lid in active))
            await asyncio.sleep(1)
        await asyncio.to_thread(tick,engine)
        assert len(started)==N and not engine.list() and len(lab_alerts)==N
        assert not any(t.done() for t in listeners)
        await phase("已结束")
        results=await batch("final",base)
        report=await request(admin,f"admin/teaching?event={event}")
        assert report["active"]==report["passed"]==N
        assert [q["solved"] for q in report["questions"]]==[N,N,0]
        assert sum(day[1] for day in report["daily"])==2*N
        print("Teaching PASS: 50 participants, 100 official submissions",flush=True)
        assert all(d["trendTasks"] == [0]*N + [1]*N for d in results)
        assert all(d["phase"]=="已结束" and len(d["trend"])==2*N and
                   len(d["ranks"])==N and all(r[1]==200 for r in d["ranks"]) for d in results)
        with db(readonly=True) as c:
            assert c.execute("select count(*) from labs where status='closed'").fetchone()[0]==N
        print(json.dumps(dict(players=N,streams=N,lab_signals=len(lab_alerts),peak=peak,
                              timings={k:stats(v) for k,v in times.items()}),indent=2))
        print("Rehearsal PASS")


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        asyncio.run(run(folder))
