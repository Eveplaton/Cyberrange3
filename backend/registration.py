import re, secrets
from . import invites
from .database import check, require


def number(data, key, default, high=50):
    raw = str(data.get(key, default))
    check(
        raw.isdecimal() and len(raw) <= 12 and 1 <= int(raw) <= high,
        "请检查人数、截止时间及报告时限",
    )
    return int(raw)


def configure_rules(c, eid, data):
    c.execute(
        "insert or replace into event_options values(?,?,?)",
        (
            eid,
            number(data, "inviteHours", 24, 168),
            int(data.get("tools") not in ("off", False)),
        ),
    )
    mode = data.get("mode", "team")
    check(mode in ("solo", "team"), "请选择赛制")
    lo, hi = (
        (1, 1)
        if mode == "solo"
        else (number(data, "minimum", 2), number(data, "maximum", 4))
    )
    cap = number(data, "capacity", 48)
    check(lo <= hi <= cap, "请确认最低人数 ≤ 每队上限 ≤ 赛事人数上限")
    deadline = (
        number(data, "until_at", 1, 32503680000) if data.get("until_at") else None
    )
    if deadline:
        check(
            deadline > c.execute("select unixepoch()").fetchone()[0], "报名截止时间已过"
        )
    manual = int(data.get("review", "manual") != "auto")
    late = int(data.get("late") in ("on", True))
    c.execute(
        "insert or replace into rules values(?,?,?,?,?,?,?,?,?,null,0)",
        (
            eid,
            mode,
            lo,
            hi,
            cap,
            manual,
            late,
            deadline,
            number(data, "hours", 24, 720),
        ),
    )


def rules(c, eid):
    row = c.execute(
        "select mode,minimum,maximum,capacity,manual,late,until_at,hours,ended,legacy from rules where event=?",
        (eid,),
    ).fetchone()
    return dict(
        invites.options(c, eid),
        **dict(
            zip(
                "mode minimum maximum capacity manual late until_at hours ended legacy".split(),
                row,
            )
        ),
    )


def active(c, eid, name):
    return bool(
        c.execute(
            "select 1 from entries where event=? and name=? and status='已通过'",
            (eid, name),
        ).fetchone()
    )


def available(rule, phase, now):
    return bool(
        (
            phase == "报名中"
            or phase == "比赛中"
            and rule["late"]
            and rule["mode"] == "solo"
        )
        and (not rule["until_at"] or rule["until_at"] > now)
    )


def entries(c, eid, me, judge):
    rows = c.execute(
        "select name,captain,status,note from entries where event=? and (? or name=?) order by rowid desc",
        (eid, judge, me),
    )
    return [
        dict(
            name=n,
            captain=u,
            status=s,
            note=t,
            people=[
                v[0]
                for v in c.execute(
                    "select login from members where event=? and name=? order by rowid",
                    (eid, n),
                )
            ],
        )
        for n, u, s, t in rows
    ]


def decide(c, eid, name, user, state, note=""):
    c.execute(
        "update entries set status=?,note=? where event=? and name=?",
        (state, note, eid, name),
    )
    c.execute(
        "insert into decisions(event,name,actor,status,note) values(?,?,?,?,?)",
        (eid, name, user, state, note),
    )


def register(c, eid, op, data, user, me, judge, phase, now):
    rule = rules(c, eid)
    solo = rule["mode"] == "solo"
    val = str(data.get("value", "")).strip()
    if op in ("approve", "reject"):
        require(judge)
        check(phase in ("报名中", "比赛中"), "赛事当前不接受审核")
        names = data.get("names")
        check(
            isinstance(names, list)
            and names
            and all(isinstance(n, str) for n in names),
            "请选择报名记录",
        )
        check(op == "approve" or 0 < len(val) <= 500, "请填写驳回原因（最多 500 字）")
        for n in names:
            check(
                c.execute(
                    "select 1 from entries where event=? and name=? and status='待审核'",
                    (eid, n),
                ).fetchone(),
                "报名状态已变更，请刷新",
            )
            decide(c, eid, n, user, "已通过" if op == "approve" else "已驳回", val)
        return "审核已保存"
    require(
        not judge
        and not c.execute(
            "select 1 from staff where event=? and login=?", (eid, user)
        ).fetchone()
    )
    check(available(rule, phase, now), "报名已截止")
    if op in ("create", "join", "solo"):
        check(not me, "已加入本场比赛")
        check(solo == (op == "solo"), "赛制不匹配")
        check(
            c.execute("select count(*) from members where event=?", (eid,)).fetchone()[
                0
            ]
            < rule["capacity"],
            "赛事人数已满",
        )
        if op == "join":
            n = invites.consume(c, eid, user, val, now)
            state = c.execute(
                "select status from entries where event=? and name=?", (eid, n)
            ).fetchone()[0]
            check(state in ("待提交", "已驳回"), "名单已锁定")
            check(
                c.execute(
                    "select count(*) from members where event=? and name=?", (eid, n)
                ).fetchone()[0]
                < rule["maximum"],
                "队伍已满",
            )
        else:
            n = user if solo else val
            check(
                solo or re.fullmatch(r"[\w-]{2,16}", n),
                "队名需为 2 至 16 位文字、数字、下划线或短横线",
            )
            check(
                not c.execute(
                    "select 1 from squads where event=? and name=?", (eid, n)
                ).fetchone(),
                "队名已使用",
            )
            token = secrets.token_urlsafe(20)
            c.execute("insert into squads values(?,?,?)", (eid, n, token))
            state = ("待审核" if rule["manual"] else "已通过") if solo else "待提交"
            c.execute(
                "insert into entries(event,name,captain,status) values(?,?,?,?)",
                (eid, n, user, state),
            )
        c.execute("insert into members values(?,?,?)", (eid, user, n))
        if op == "create":
            invites.issue(c, eid, n, rule, now, True)
        return state if solo else ("已创建队伍" if op == "create" else "已加入队伍")
    check(me, "尚未报名")
    row = entries(c, eid, me, False)[0]
    captain = row["captain"] == user
    if op == "leave":
        check(row["status"] in ("待提交", "已驳回"), "请先撤回报名")
        person = val or user
        require((captain or person == user) and person in row["people"])
        check(person != row["captain"] or len(row["people"]) == 1, "请先移除其他队员")
        c.execute("delete from members where event=? and login=?", (eid, person))
        if len(row["people"]) == 1:
            c.execute("delete from invites where event=? and team=?", (eid, me))
            c.execute("delete from entries where event=? and name=?", (eid, me))
            c.execute("delete from squads where event=? and name=?", (eid, me))
        else:
            c.execute(
                "update squads set token=? where event=? and name=?",
                (secrets.token_urlsafe(20), eid, me),
            )
        return "已更新名单"
    require(captain)
    if op in ("issue", "revoke", "transfer-captain", "disband"):
        check(not solo and row["status"] in ("待提交", "已驳回"), "名单已锁定")
        if op == "issue":
            invites.issue(c, eid, me, rule, now)
            return "已补齐空余名额的邀请码"
        if op == "revoke":
            check(
                c.execute(
                    "update invites set revoked=1 where event=? and team=? and id=? and used is null and revoked=0 and expires>?",
                    (eid, me, val, now),
                ).rowcount,
                "邀请码已失效",
            )
            return "已撤销"
        if op == "transfer-captain":
            check(val in row["people"] and val != user, "请选择队员")
            invites.revoke(c, eid, me)
            c.execute(
                "update entries set captain=? where event=? and name=?", (val, eid, me)
            )
            return "已转让，旧邀请码全部失效"
        c.execute("delete from invites where event=? and team=?", (eid, me))
        for table in ("members", "entries", "squads"):
            c.execute(f"delete from {table} where event=? and name=?", (eid, me))
        return "队伍已解散"
    if op == "withdraw":
        check(
            phase == "报名中" and row["status"] in ("待审核", "已通过"),
            "当前无法撤回",
        )
        decide(c, eid, me, user, "待提交")
        return "已撤回"
    check(row["status"] in ("待提交", "已驳回"), "请勿重复提交")
    check(
        rule["minimum"] <= len(row["people"]) <= rule["maximum"], "队伍人数不符合要求"
    )
    invites.revoke(c, eid, me)
    state = "待审核" if rule["manual"] else "已通过"
    decide(c, eid, me, user, state)
    return state
