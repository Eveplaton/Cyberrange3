import re, secrets
from fastapi import APIRouter, Request, HTTPException
from .database import db, identity, require, check
from .questions import questions, manage

router = APIRouter()
transitions = {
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
        "select title,description,phase,cutoff,owner from events where id=?", (eid,)
    ).fetchone()
    if not event:
        raise HTTPException(404, "赛事不存在")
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
    with db() as c:
        user, _ = identity(c, r)
        return [
            dict(id=i, title=t, description=d, phase=p, count=n, team=team)
            for i, t, d, p, n, team in c.execute(
                """
            select e.id,title,description,phase,(select count(*) from squads where event=e.id),m.name
            from events e left join members m on m.event=e.id and m.login=? order by e.id desc""",
                (user,),
            )
        ]


@router.post("")
def create(data: dict, r: Request):
    with db() as c:
        user, perms = identity(c, r)
        require("创建赛事" in perms)
        title, desc = metadata(data, c)
        return c.execute(
            "insert into events(title,description,phase,owner) values(?,?,'报名中',?)",
            (title, desc, user),
        ).lastrowid


@router.get("/{eid}")
def detail(eid: int, r: Request):
    with db() as c:
        user, me, (title, description, phase, cut, owner), judge = context(c, r, eid)
        ranks = c.execute(
            """select t.name,coalesce(sum(a.points),0) score from squads t
            left join scores a on a.event=t.event and a.name=t.name and a.practice=0 and a.points>0 and (? is null or a.id<=?)
            where t.event=? group by t.name order by score desc,max(a.id),t.name""",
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
        return dict(
            id=eid,
            title=title,
            description=description,
            phase=phase,
            judge=judge,
            roster=roster,
            me=me,
            ranks=ranks,
            done=done,
            history=history,
            options=transitions[phase],
            tasks=questions(c, eid, judge or (me and phase != "报名中")),
        )


@router.post("/{eid}/{op}")
def change(eid: int, op: str, data: dict, r: Request):
    value = str(data.get("value", "")).strip()
    with db() as c:
        user, me, (_, _, phase, _, _), judge = context(c, r, eid)
        require(user)
        if op in ("create", "join"):
            check(phase in ("报名中", "比赛中"), "报名已截止")
            check(not me, "本场已有队伍")
            token = value
            if op == "create":
                check(
                    re.fullmatch(r"[\w-]{2,16}", value),
                    "队名需为 2 至 16 位文字、数字、下划线或短横线",
                )
                check(
                    not c.execute(
                        "select 1 from squads where event=? and name=?", (eid, value)
                    ).fetchone(),
                    "队名已使用",
                )
                token = secrets.token_urlsafe(20)
                c.execute("insert into squads values(?,?,?)", (eid, value, token))
            row = c.execute(
                "select name from squads where event=? and token=?", (eid, token)
            ).fetchone()
            check(row, "本场队伍码无效")
            c.execute("insert into members values(?,?,?)", (eid, user, row[0]))
            return "请保存队伍码以邀请队友：" + token
        if op == "submit":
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
            score = question[0] if value == question[1] else 0
            c.execute(
                "insert into scores(event,name,task,points,practice) values(?,?,?,?,?)",
                (eid, me, i, score, int(phase == "复现中")),
            )
            return (
                ("练习完成，不计分" if phase == "复现中" else f"回答正确 +{score}")
                if score
                else "答案有误，请重试"
            )
        require(judge)
        if op in ("add-question", "edit-question", "delete-question"):
            check(phase == "报名中", "开赛后题目已锁定")
            return manage(c, eid, op, data, user)
        if op == "edit":
            title, desc = metadata(data, c, eid)
            c.execute(
                "update events set title=?,description=? where id=?", (title, desc, eid)
            )
        elif op == "remove":
            check(phase == "报名中", "仅报名期间可移除成员")
            check(
                c.execute(
                    "delete from members where event=? and login=?", (eid, value)
                ).rowcount,
                "成员不存在",
            )
            c.execute(
                "delete from squads where event=? and name not in (select name from members where event=?)",
                (eid, eid),
            )
        else:
            check(op == "phase" and value in transitions[phase], "无效状态变更")
            if value == "比赛中":
                check(
                    c.execute(
                        "select 1 from questions where event=? and deleted=0", (eid,)
                    ).fetchone(),
                    "请先创建至少一道题目",
                )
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
        c.execute(
            "insert into audit(actor,op,target) values(?,?,?)",
            (user, op, f"{eid}:{value}"),
        )
        return "赛事已更新"
