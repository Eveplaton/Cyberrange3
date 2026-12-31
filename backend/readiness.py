"""Competition checks shared by the judge UI, manual starts and scheduled starts."""
import json
import os
from pathlib import Path
from .images import mapping

LIMIT = max(1, min(8, int(os.getenv("LAB_LIMIT", "8"))))
PREP_SECONDS = 15 * 60


def online(c):
    return bool(c.execute("select ready and seen>=unixepoch()-40 from runtime").fetchone()[0])


def capacity(c, now):
    row = c.execute("select reserve from lab_policy where id=1").fetchone()
    reserved = min(LIMIT, row[0]) if row else min(2, LIMIT // 2)
    competing = c.execute(
        """select 1 from events e left join schedules s on e.id=s.event
        where (e.phase in ('比赛中','封榜中') or
          (e.phase='报名中' and s.start between ? and ?))
        and not exists (select 1 from trash where kind='event' and ref=e.id)
        and exists (select 1 from lab_tasks l join questions q on q.event=l.event
                    and q.id=l.task where l.event=e.id and q.deleted=0) limit 1""",
        (now, now + PREP_SECONDS),
    ).fetchone()
    active = reserved if competing else 0
    total, other = c.execute(
        """select count(*),coalesce(sum(mode!='match'),0) from labs
           where status in ('starting','running','closing')"""
    ).fetchone()
    return dict(limit=LIMIT, reserve=reserved, active=active, occupied=total,
                other=other, sharedFree=max(0, min(LIMIT-total, LIMIT-active-other)))


def checks(c, eid, now):
    rows = []
    def add(name, message, state="ok"):
        rows.append(dict(name=name, message=message, state=state))

    phase, start, finish = c.execute(
        """select e.phase,s.start,s.finish from events e
        left join schedules s on e.id=s.event where e.id=?""", (eid,)
    ).fetchone()
    if start and (finish <= now or (phase == "草稿" and start <= now)):
        add("赛程", "时间已过，请更新赛程", "block")
    else:
        add("赛程", "定时开赛" if start else "手动开赛")

    tasks = c.execute(
        """select q.id,q.points,l.kind,m.files from questions q
           left join lab_tasks l on l.event=q.event and l.task=q.id
           left join materials m on m.event=q.event and m.task=q.id
           where q.event=? and q.deleted=0""", (eid,)
    ).fetchall()
    if not tasks:
        add("题目", "请先创建至少一道题目", "block")
    elif any(points <= 0 for _, points, _, _ in tasks):
        add("题目", "请修正非正分值", "block")
    else:
        add("题目", f"{len(tasks)} 道题 · {sum(t[1] for t in tasks)} 分")
    public = c.execute(
        """select 1 from (select event,task,item from origins union select event,task,item from saved_sources) o
           join releases r on o.item=r.item join questions q on o.event=q.event and o.task=q.id
           where o.event=? and q.deleted=0""", (eid,)
    ).fetchone()
    add("公开冲突", "已有赛题公开练习过，请先更换" if public else "无已知冲突",
        "block" if public else "ok")

    folder = Path(os.getenv("DB", "game.db")).resolve().parent / "storage"
    missing, files = set(), 0
    for task, _, _, raw in tasks:
        for f in json.loads(raw or "[]"):
            files += 1
            file = c.execute(
                """select coalesce(a.source,b.id),b.size from assets b
                   left join asset_alias a on b.id=a.id where b.id=?""", (f,)
            ).fetchone()
            try:
                if not file or not (folder / file[0]).is_file() or (folder / file[0]).stat().st_size != file[1]:
                    missing.add(str(task))
            except OSError:
                missing.add(str(task))
    add("附件", "缺失或大小异常，题号 " + "、".join(sorted(missing)) if missing else f"已检查 {files} 个文件",
        "block" if missing else "ok")

    approved, pending = c.execute(
        """select count(*) filter(where status='已通过'),count(*) filter(where status='待审核')
           from entries where event=?""", (eid,)
    ).fetchone()
    add("报名", f"{approved} 个单位已通过 · {pending} 待审核",
        "warn" if pending or (phase == "报名中" and not approved) else "ok")
    kinds = {t[2] for t in tasks if t[2]}
    if kinds:
        ready = online(c)
        add("调度服务", "Worker 在线" if ready else "Worker 离线，检查服务及心跳",
            "ok" if ready else "block")
        tags = mapping(c)
        bad = [kind for kind in sorted(kinds) if not c.execute(
            "select 1 from images where tag=? and present=1 and enabled=1",
            (tags.get(kind),)
        ).fetchone()]
        add("题目镜像", "不可用：" + "、".join(bad) if bad else f"{len(kinds)} 种题型均可用",
            "block" if bad else "ok")
        cap = capacity(c, now)
        free = max(0, LIMIT-cap["occupied"])
        add("容器容量", f"当前空闲 {free}/{LIMIT} · 比赛预留配置 {cap['reserve']} 席" +
            ("，可能排队" if approved > free or not free else ""),
            "warn" if approved > free or not free else "ok")
    else:
        add("运行环境", "全部为静态题，无需 Docker")
    return rows


def blockers(rows):
    return "；".join(x["message"] for x in rows if x["state"] == "block")
