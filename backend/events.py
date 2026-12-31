from .audit import record
from . import invites
import re, secrets
from fastapi import APIRouter, Request, HTTPException
from .database import db, identity, require, check
from .questions import questions

from .registration import active, entries, available, rules, configure_rules, register
from .schedule import configure, timing, sync, snapshot
from .readiness import checks, blockers

router = APIRouter()
transitions = {
    "草稿": ["报名中"],
    "报名中": ["比赛中"],
    "比赛中": ["封榜中", "已结束"],
    "封榜中": ["已结束"],
    "已结束": ["复现中"],
    "复现中": [],
}


def metadata(data, c, eid=0):
    title = str(data.get("title", "")).strip()
    desc = str(data.get("description", "")).strip()
    check(2 <= len(title) <= 48 and len(desc) <= 500, "标题需 2–48 字，简介最多 500 字")
    check(
        not c.execute(
            "select 1 from events where title=? and id<>?", (title, eid)
        ).fetchone(),
        "赛事名称重复",
    )
    return title, desc


def context(c, r, eid):
    user, perms = identity(c, r)
    event = c.execute(
        "select title,description,phase,cutoff,owner from events where id=? and id not in (select ref from trash where kind='event')",
        (eid,),
    ).fetchone()
    if not event:
        raise HTTPException(404, "赛事不存在")
    if event[2] == "草稿":
        require(user == event[4] or f"event:{eid}" in perms)
    member = c.execute(
        "select name from members where event=? and login=?", (eid, user)
    ).fetchone()
    return (
        user,
        member[0] if member else None,
        event,
        user == event[4] or f"event:{eid}" in perms,
    )


@router.get("")
def events(r: Request):
    with snapshot() as (c, now):
        user, perms = identity(c, r)
        return [
            dict(
                id=i,
                title=t,
                description=d,
                phase=p,
                count=n,
                mode=mode,
                team=team,
                registrationStatus=status,
                now=now,
                tools=bool(tools),
                pausedAt=paused,
                hold=bool(held),
                start=start,
                finish=end,
                judge=user == owner or f"event:{i}" in perms,
            )
            for i, t, d, p, n, team, owner, start, end, mode, status, tools, paused, held in c.execute(
                """
            select e.id,title,description,phase,(select count(*) from entries where event=e.id and status='已通过'),m.name,e.owner,s.start,s.finish,r.mode,reg.status,
                   coalesce(o.tools,1),case when h.kind='pause' then h.at end,h.kind='hold'
            from events e join rules r on r.event=e.id left join schedules s on s.event=e.id left join event_options o on o.event=e.id
            left join event_stops h on h.event=e.id left join members m on m.event=e.id and m.login=?
            left join entries reg on reg.event=e.id and reg.name=m.name where e.id not in (select ref from trash where kind='event') order by e.id desc""",
                (user,),
            )
            if p != "草稿" or user == owner or f"event:{i}" in perms
        ]


@router.post("")
def create(data: dict, r: Request):
    with db() as c:
        user, perms = identity(c, r)
        require("创建赛事" in perms)
        title, desc = metadata(data, c)
        eid = c.execute(
            "insert into events(title,description,phase,owner) values(?,?,'草稿',?)",
            (title, desc, user),
        ).lastrowid
        configure(c, eid, data)
        configure_rules(c, eid, data)
        r.state.audit_target = f"赛事 #{eid}"
        return eid


@router.get("/{eid}")
def detail(eid: int, r: Request):
    with snapshot(detail=eid) as (c, now):
        user, me, (title, description, phase, cut, owner), judge = context(c, r, eid)
        ranks = c.execute(
            """select t.name,coalesce(sum(a.points),0) score from squads t
            left join scores a on a.event=t.event and a.name=t.name and a.practice=0 and a.points>0 and (? is null or a.id<=?)
            join entries reg on reg.event=t.event and reg.name=t.name and reg.status='已通过' where t.event=? group by t.name order by score desc,max(a.id),t.name""",
            (cut, cut, eid),
        ).fetchall()
        done = [
            x[0]
            for x in c.execute(
                "select task from scores where event=? and name=? and points>0",
                (eid, me),
            )
        ]
        history = c.execute(
            "select task,points,practice,at from scores where event=? and name=? order by id desc limit 50",
            (eid, me),
        ).fetchall()
        roster = (
            c.execute(
                "select name,login from members where event=? order by name", (eid,)
            ).fetchall()
            if judge
            else []
        )
        start, freeze, finish = timing(c, eid)
        allowed = active(c, eid, me)
        rule = rules(c, eid)
        reg = entries(c, eid, me, judge)
        mine = next((v for v in reg if v["name"] == me), None)
        codes = (
            invites.listing(
                c,
                eid,
                me,
                now,
                available(rule, phase, now) and mine["status"] in ("待提交", "已驳回"),
            )
            if mine and mine["captain"] == user and rule["mode"] == "team" and not judge
            else []
        )
        show_tasks = judge or (allowed and phase not in ("报名中", "草稿"))
        from .library import attachments
        from .reports import overview

        stop = c.execute("select kind,at,reason from event_stops where event=?", (eid,)).fetchone()
        personal = c.execute(
            "select coalesce(sum(points),0) from scores where event=? and name=? and practice=0 and points>0",
            (eid, me),
        ).fetchone()[0] if me and allowed else None
        # The chart and replay must use exactly the same ordered, public solves.
        timeline = c.execute(
            """select name,points,at,task from scores where event=? and points>0
               and practice=0 and (? is null or id<=?) order by id""",
            (eid, cut, cut),
        ).fetchall()
        replay = show_tasks and phase in ("比赛中", "封榜中", "已结束", "复现中")
        return dict(
            myScore=personal,
            pausedAt=stop[1] if stop and stop[0] == "pause" else None,
            hold=bool(stop and stop[0] == "hold"),
            stopReason=stop[2] if stop and (judge or stop[0] == "pause") else "",
            now=now,
            rule=rule,
            entries=reg,
            approved=allowed,
            canRegister=available(rule, phase, now),
            captain=bool(mine and mine["captain"] == user),
            labs=dict(
                c.execute("select task,kind from lab_tasks where event=?", (eid,))
            )
            if show_tasks
            else {},
            materials=attachments(c, eid) if show_tasks else {},
            origins={
                tid: [item, v]
                for tid, item, v in c.execute(
                    "select task,item,version from origins where event=?", (eid,)
                )
            }
            if judge
            else {},
            papers=overview(c, eid, me, judge)
            if phase in ("已结束", "复现中") and (allowed or judge)
            else [],
            solved=[
                x[0]
                for x in c.execute(
                    "select task from scores where event=? and name=? and points>0 and practice=0",
                    (eid, me),
                )
            ],
            start=start,
            freeze=freeze,
            finish=finish,
            invites=codes,
            invite=next((i["code"] for i in codes if i["code"]), None),
            teammates=[
                x[0]
                for x in c.execute(
                    "select login from members where event=? and name=?", (eid, me)
                )
            ],
            notices=c.execute(
                "select body,at from notices where event=? order by id desc limit 20",
                (eid,),
            ).fetchall(),
            id=eid,
            title=title,
            description=description,
            phase=phase,
            judge=judge,
            roster=roster,
            me=me,
            ranks=ranks,
            trend=[row[:3] for row in timeline],
            trendTasks=[row[3] for row in timeline] if replay else None,
            done=done,
            history=history,
            options=[]
            if start and phase in ("报名中", "比赛中", "封榜中")
            else transitions[phase],
            tasks=questions(c, eid, True) if show_tasks else [],
        )


@router.get("/{eid}/readiness")
def readiness(eid: int, r: Request):
    with snapshot() as (c, now):
        require(context(c, r, eid)[3])
        return dict(now=now, items=checks(c, eid, now))


@router.post("/{eid}/{op}")
def change(eid: int, op: str, data: dict, r: Request):
    value = str(data.get("value", "")).strip()
    with db() as c:
        now = sync(c)
        user, me, (_, _, phase, _, _), judge = context(c, r, eid)
        require(user)
        stop = c.execute("select kind,at from event_stops where event=?", (eid,)).fetchone()
        if op in ("pause", "resume", "extend"):
            require(judge)
            check(phase in ("比赛中", "封榜中"), "当前阶段不允许此操作")
            check(1 <= len(value) <= 160, "请填写不超过 160 字的操作原因")
            minutes = data.get("minutes")
            if op == "pause":
                check(not stop, "比赛已暂停")
                c.execute("insert into event_stops values(?, 'pause', ?, ?)", (eid, now, value))
                label = "暂停比赛"
            elif op == "resume":
                check(stop and stop[0] == "pause", "比赛尚未暂停")
                delay = max(0, now-stop[1])
                c.execute("""update schedules set finish=finish+?,
                    freeze=case when freeze>? then freeze+? else freeze end where event=?""",
                    (delay, stop[1], delay, eid))
                c.execute("delete from event_stops where event=?", (eid,))
                label = "恢复比赛"
            else:
                check(timing(c, eid)[2] and type(minutes) is int and 1 <= minutes <= 180,
                      "仅定时赛可加时，每次 1 至 180 分钟")
                c.execute("update schedules set finish=finish+? where event=?", (minutes*60, eid))
                label = f"延长 {minutes} 分钟"
            c.execute("insert into notices(event,body) values(?,?)", (eid, f"{label} · {value}"))
            r.state.audit_target = f"赛事 #{eid} · {label} · {value[:80]}"
            record(c, r, 200)
            return label + "成功"
        if stop and stop[0] == "pause":
            check(op not in ("submit", "phase"), "比赛暂停中，请等待恢复")
        if op in (
            "create",
            "join",
            "issue",
            "revoke",
            "disband",
            "transfer-captain",
            "solo",
            "apply",
            "withdraw",
            "approve",
            "reject",
            "leave",
        ):
            if (
                op == "join"
                and c.execute(
                    "select count(*) from audit where actor=? and op='join' and status=400 and at>=datetime('now','-5 minutes')",
                    (user,),
                ).fetchone()[0]
                >= 6
            ):
                raise HTTPException(429, "尝试过多，请五分钟后重试")
            result = register(c, eid, op, data, user, me, judge, phase, now)
            team = me or next(
                (
                    n
                    for (n,) in c.execute(
                        "select name from members where event=? and login=?",
                        (eid, user),
                    )
                ),
                "",
            )
            if op in (
                "create",
                "join",
                "leave",
                "transfer-captain",
                "disband",
                "issue",
                "revoke",
            ):
                r.state.audit_target = f"赛事 #{eid} · {team}" + (
                    " · " + value if op in ("leave", "transfer-captain") else ""
                )
            record(c, r, 200)
            return result
        if op == "submit":
            require(
                not judge
                and active(c, eid, me)
                and not c.execute(
                    "select 1 from staff where event=? and login=?", (eid, user)
                ).fetchone()
            )
            check(me and phase in ("比赛中", "封榜中", "复现中"), "当前无法答题")
            i = data.get("task")
            check(type(i) == int and 0 <= i < 2**63 and value, "请检查题目和答案")
            check(
                not c.execute(
                    "select 1 from scores where event=? and name=? and task=? and points>0",
                    (eid, me, i),
                ).fetchone(),
                "本队已完成",
            )
            question = c.execute(
                "select points,answer from questions where event=? and id=? and deleted=0",
                (eid, i),
            ).fetchone()
            check(question, "题目不存在")
            if c.execute(
                "select 1 from lab_tasks where event=? and task=?", (eid, i)
            ).fetchone():
                from .training import verify

                correct = verify(
                    c, eid, i, me, 0, "review" if phase == "复现中" else "match", value
                )
            else:
                correct = value == question[1]
            score = question[0] if correct else 0
            c.execute(
                "insert into scores(event,name,task,points,practice) values(?,?,?,?,?)",
                (eid, me, i, score, int(phase == "复现中")),
            )
            record(c, r, 200)
            return (
                ("练习完成，不计分" if phase == "复现中" else f"回答正确 +{score}")
                if score
                else "答案有误，请重试"
            )
        require(judge)
        if op in ("add-question", "edit-question", "delete-question"):
            check(phase in ("草稿", "报名中"), "开赛后题目已锁定")
            if phase == "报名中" and op == "delete-question":
                check(
                    c.execute(
                        "select count(*) from questions where event=? and deleted=0",
                        (eid,),
                    ).fetchone()[0]
                    > 1,
                    "发布后需保留至少一题",
                )
            from .library import save_event

            return save_event(c, eid, op, data, user, request=r)
        if op == "notice":
            check(0 < len(value) <= 500, "公告需为 1 至 500 字")
            c.execute("insert into notices(event,body) values(?,?)", (eid, value))
            return "公告已发布"
        if op == "edit":
            if phase in ("草稿", "报名中"):
                configure(c, eid, data)
            if "mode" in data:
                check(phase == "草稿", "发布后不可变更参赛规则")
                configure_rules(c, eid, data)
            title, desc = metadata(data, c, eid)
            c.execute(
                "update events set title=?,description=? where id=?", (title, desc, eid)
            )
        elif op == "remove":
            check(phase == "报名中", "仅报名期间可移除成员")
            found = c.execute(
                "select name from members where event=? and login=?", (eid, value)
            ).fetchone()
            check(found, "成员不存在")
            removed = found[0]
            check(
                c.execute(
                    "select status from entries where event=? and name=?",
                    (eid, removed),
                ).fetchone()[0]
                in ("待提交", "已驳回"),
                "名单已锁定",
            )
            invites.revoke(c, eid, removed)
            c.execute(
                "update squads set token=? where event=? and name=(select name from members where event=? and login=?)",
                (secrets.token_urlsafe(20), eid, eid, value),
            )
            check(
                c.execute(
                    "delete from members where event=? and login=?", (eid, value)
                ).rowcount,
                "成员不存在",
            )
            c.execute(
                """update entries set captain=(select login from members where event=entries.event and name=entries.name order by rowid limit 1),status='待提交' where event=? and name=?""",
                (eid, removed),
            )
            c.execute(
                "delete from invites where event=? and team in (select name from entries where event=? and captain is null)",
                (eid, eid),
            )
            c.execute("delete from entries where event=? and captain is null", (eid,))
            c.execute(
                "delete from squads where event=? and name not in (select name from members where event=?)",
                (eid, eid),
            )
        else:
            check(op == "phase" and value in transitions[phase], "无效状态变更")
            start = timing(c, eid)[0]
            check(not start or phase in ("草稿", "已结束"), "当前为自动赛程")
            if phase == "草稿" and start:
                check(start > now, "开赛时间已过，请编辑赛程")
            if value in ("报名中", "比赛中"):
                reason = blockers(checks(c, eid, now))
                check(not reason, reason)
            if value == "已结束":
                c.execute("update rules set ended=? where event=?", (now, eid))
            cutoff = (
                c.execute(
                    "select coalesce(max(id),0) from scores where event=?", (eid,)
                ).fetchone()[0]
                if value == "封榜中"
                else None
            )
            c.execute(
                "update events set phase=?,cutoff=? where id=?", (value, cutoff, eid)
            )

        r.state.audit_target = (
            f"{eid}:{value}" if op in ("phase", "remove") else f"赛事 #{eid}"
        )
        record(c, r, 200)
        return "赛事已更新"
