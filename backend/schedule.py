from time import time
from .database import check


def configure(c, eid, data):
    if "start" not in data:
        return
    start, freeze, end = (data.get(k) for k in ("start", "freeze", "finish"))
    if not all(x is None for x in (start, freeze, end)):
        check(
            type(start) == int
            and type(end) == int
            and time() < start < end < 32503680000,
            "请设置未来的开赛时间和更晚的结束时间，或全部留空手动控制",
        )
        check(
            freeze is None or type(freeze) == int and start < freeze < end,
            "封榜时间必须在开赛和结束之间",
        )
    c.execute(
        "insert or replace into schedules values(?,?,?,?)", (eid, start, freeze, end)
    )


def timing(c, eid):
    return c.execute(
        "select start,freeze,finish from schedules where event=?", (eid,)
    ).fetchone() or (None, None, None)


def sync(c):
    # Run before reads and submissions in the same write transaction.
    now = int(time())
    for eid, phase, start, freeze, end in c.execute(
        """
        select e.id,e.phase,s.start,s.freeze,s.finish from events e join schedules s on s.event=e.id
        where e.id not in (select ref from trash where kind='event') and e.phase in ('报名中','比赛中','封榜中') and s.start<=?""",
        (now,),
    ).fetchall():
        next_phase = (
            "已结束"
            if now >= end
            else "封榜中"
            if freeze and now >= freeze
            else "比赛中"
        )
        if phase == next_phase:
            continue
        if next_phase == "已结束":
            c.execute("update rules set ended=? where event=?", (end, eid))
        cutoff = None
        if next_phase == "封榜中":
            cutoff = c.execute(
                "select coalesce(max(id),0) from scores where event=?", (eid,)
            ).fetchone()[0]
        c.execute(
            "update events set phase=?,cutoff=? where id=?", (next_phase, cutoff, eid)
        )
        c.execute(
            "insert into audit(actor,op,target) values('system','phase',?)",
            (f"{eid}:{next_phase}",),
        )
    return now
