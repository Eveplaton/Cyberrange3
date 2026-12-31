"""SSE invalidations only. Clients always fetch protected data via existing routes."""
import asyncio
import time
from collections import defaultdict
from fastapi import APIRouter, Query, Request
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool
from .database import identity, require
from .events import context
from .schedule import snapshot
from .readiness import online

router = APIRouter()


def collect():
    """One consistent read per sampling interval, shared by all listeners."""
    with snapshot() as (c, _):
        sessions = dict(c.execute(
            """select s.token,u.login from sessions s join users u using(login)
               where s.expires>unixepoch() and u.active=1"""
        ))
        events = {}
        scores = {}
        members = {}
        overview = {}
        for eid, phase, cutoff, stop, end, notice in c.execute(
            """select e.id,e.phase,e.cutoff,h.at,s.finish,
                      (select max(id) from notices where event=e.id)
               from events e left join schedules s on e.id=s.event
               left join event_stops h on h.event=e.id
               where e.phase in ('报名中','比赛中','封榜中')
               and not exists (select 1 from trash where kind='event' and ref=e.id)"""
        ).fetchall():
            # During freeze the public fingerprint must never track hidden solves.
            public = cutoff if cutoff is not None else c.execute(
                "select max(id) from scores where event=? and practice=0 and points>0", (eid,)
            ).fetchone()[0]
            # A revision, not the roster itself, is compared inside this process.
            roster = tuple(c.execute(
                "select name,captain,status from entries where event=? order by name", (eid,)
            ))
            overview[eid] = (phase, stop, end, sum(row[2] == "已通过" for row in roster))
            events[eid] = (phase, stop, end, notice, public, roster)
            if cutoff is not None:
                for team, last in c.execute(
                    """select name,max(id) from scores where event=? and practice=0
                       and points>0 and id>? group by name""", (eid, cutoff)
                ):
                    scores[eid, team] = last
            for login, team, state in c.execute(
                """select m.login,m.name,r.status from members m left join entries r
                   on r.event=m.event and r.name=m.name where m.event=?""", (eid,)
            ):
                members[eid, login] = (team, state)
        labs = defaultdict(list)
        for login, lid, state, expires in c.execute(
            """select case when l.event=0 then l.owner else m.login end,l.id,l.status,l.expires
               from labs l left join members m on l.event=m.event and l.owner=m.name
               where l.status in ('queued','starting','running','closing') order by l.id"""
        ):
            labs[login].append((lid, state, expires))
        return sessions, events, scores, members, labs, online(c), overview


def fingerprint(data, sid, user, eid):
    sessions, events, scores, members, labs, ready, overview = data
    if sessions.get(sid) != user:
        return None
    team, state = members.get((eid, user), (None, None))
    local = tuple((e, m) for (e, u), m in members.items() if u == user)
    return (events.get(eid), team, state, scores.get((eid, team))), (ready, labs.get(user)), (overview, local)


async def sample(app):
    loop = asyncio.get_running_loop()
    last = getattr(app.state, "live_sample", None)
    if not last or last[1].get_loop() is not loop or (last[1].done() and time.monotonic()-last[0] >= 0.85):
        last = (time.monotonic(), loop.create_task(run_in_threadpool(collect)))
        app.state.live_sample = last
    return await asyncio.shield(last[1])


@router.get("/live")
def live(r: Request, event: int = Query(0, ge=0, le=10**12)):
    with snapshot() as (c, _):
        user, _ = identity(c, r)
        require(user)
        if event:
            context(c, r, event)
    sid = r.cookies.get("sid")

    async def stream():
        previous = None
        keepalive = time.monotonic()
        while not await r.is_disconnected():
            state = fingerprint(await sample(r.app), sid, user, event)
            # A login can be newer than the shared sample, especially when
            # switching accounts. Recheck after one sample interval before expiry.
            if state is None and previous is None:
                await asyncio.sleep(1)
                state = fingerprint(await sample(r.app), sid, user, event)
            if state is None:
                yield "event: expired\ndata: 1\n\n"
                return
            if previous is None:
                yield "retry: 3000\ndata: ready\n\n"
            else:
                if state[2] != previous[2]:
                    yield "data: summary\n\n"
                elif state[0] != previous[0]:
                    yield "data: match\n\n"
                if state[1] != previous[1]:
                    yield "data: labs\n\n"
            previous = state
            if time.monotonic() - keepalive >= 12:
                yield "data: heartbeat\n\n"
                keepalive = time.monotonic()
            await asyncio.sleep(1)

    return StreamingResponse(stream(), media_type="text/event-stream",
        headers={"Cache-Control": "private, no-cache, no-store", "X-Accel-Buffering": "no"})
