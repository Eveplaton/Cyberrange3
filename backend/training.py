import hashlib, json, sqlite3
from typing import Literal
from fastapi import APIRouter, Request, Response
from fastapi.responses import FileResponse
from .audit import record
from .database import db, identity, check, require
from .schedule import sync, snapshot
from .events import context
from .registration import active
from .library import body, filemeta, physical, storage
from .images import NAMES as APPS, IMAGES, WEB, call, available
import httpx
from fastapi import HTTPException
from .readiness import LIMIT, online, capacity

router = APIRouter()
LIVE = "('queued','starting','running','closing')"
FIELDS = "id,event,task,owner,mode,kind,status,created,expires,renewals,memory,cpu"


def release(c, item):
    row = c.execute(
        """select version,body from releases join editions using(item,version)
        where item=? and online=1""",
        (item,),
    ).fetchone()
    require(row)
    return row[0], json.loads(row[1])


@router.post("/practice/{item}/publish")
def publish(item: int, r: Request, data: dict):
    with db() as c:
        user, p = identity(c, r)
        require({"公共题库", "发布练习"} <= p)
        _, v, state, creator = body(c, item)
        require(user in ("admin", creator))
        r.state.audit_target = f"P{item}"
        online = data.get("online")
        check(type(online) == bool and data.get("version") == v, "题目已变更，请刷新")
        if online:
            sync(c)
            check(state == "可用", "仅可发布可用题目")
            check(
                not c.execute(
                    """select 1 from (select event,task,item from origins union all
                select event,task,item from saved_sources) o join events e on o.event=e.id
                join questions q on q.event=o.event and q.id=o.task
                where e.id not in (select ref from trash where kind='event') and o.item=? and q.deleted=0 and e.phase not in ('已结束','复现中')""",
                    (item,),
                ).fetchone(),
                "题目关联未结束的赛事，暂不可发布",
            )
            c.execute(
                "insert or replace into releases values(?,?,1,unixepoch())", (item, v)
            )
        else:
            c.execute("update releases set online=0 where item=?", (item,))
        c.execute(
            f"update labs set status='closing' where event=0 and task=? and status in {LIVE} and (version<>? or ?=0)",
            (item, v, online),
        )
        return "已发布" if online else "已下架"


@router.get("/growth")
def growth(r: Request, response: Response):
    """Personal activity in UTC+8. Keep history independent of current releases."""
    from datetime import date, timedelta

    with db(readonly=True) as c:
        user, _ = identity(c, r)
        require(user)
        response.headers["Cache-Control"] = "private, no-store"
        today = date.fromisoformat(c.execute("select date('now','+8 hours')").fetchone()[0])
        days = dict(c.execute(
            """select date(at,'unixepoch','+8 hours'),count(*) from trials
               where login=? group by 1""", (user,)
        ))
        streak = 0
        while (today - timedelta(days=streak)).isoformat() in days:
            streak += 1
        tasks = []
        for item, raw, passed, last, saved in c.execute(
            """select r.item,e.body,max(t.correct),max(t.at),
                      exists(select 1 from favorites where item=r.item and login=?)
               from releases r join editions e using(item,version)
               left join trials t on t.item=r.item and t.version=r.version and t.login=?
               where r.online=1 group by r.item order by r.item""", (user,user)
        ):
            q = json.loads(raw)
            tasks.append(dict(id=item, title=q["title"], category=q.get("category") or "综合",
                              difficulty=q.get("difficulty") or "未分级",
                              passed=passed, last=last, saved=bool(saved)))
        activity = []
        for offset in reversed(range(112)):
            day = (today - timedelta(days=offset)).isoformat()
            activity.append([day, days.get(day, 0)])
        from .coach import recommend
        return dict(activity=activity, streak=streak, tasks=tasks, recommendations=recommend(tasks))


@router.get("/practice")
def catalog(r: Request, response: Response):
    with db() as c:
        user, _ = identity(c, r)
        response.headers["Cache-Control"] = "private, no-store"
        result = []
        for item, v, raw, saved, count, passed, last in c.execute(
            """select r.item,r.version,e.body,
            exists(select 1 from favorites where item=r.item and login=?),
            count(distinct case when correct then t.login end),
            max(case when t.login=? then correct end),max(case when t.login=? then t.at end)
            from releases r join editions e using(item,version)
            left join trials t on t.item=r.item and t.version=r.version where online=1
            group by r.item order by r.at desc,r.item desc""",
            (user, user, user),
        ):
            q = json.loads(raw)
            result.append(
                dict(
                    id=item,
                    version=v,
                    saved=bool(saved),
                    count=count,
                    passed=passed,
                    last=last,
                    **{
                        k: q.get(k, "")
                        for k in ("title", "category", "tags", "difficulty", "kind")
                    },
                )
            )
        return result


@router.get("/practice/{item}")
def detail(item: int, r: Request, response: Response):
    with db() as c:
        user, _ = identity(c, r)
        require(user)
        v, q = release(c, item)
        response.headers["Cache-Control"] = "private, no-store"
        history = c.execute(
            "select at,correct from trials where login=? and item=? and version=? order by id desc limit 20",
            (user, item, v),
        ).fetchall()
        return dict(
            version=v,
            prompt=q["prompt"],
            sample=q["sample"],
            files=[filemeta(c, f) for f in q["files"]],
            history=history,
        )


@router.get("/practice/{item}/files/{f}")
def attachment(item: int, f: str, r: Request):
    with db() as c:
        require(identity(c, r)[0])
        require(f in release(c, item)[1]["files"])
        path = storage / physical(c, f)
        check(path.is_file(), "文件缺失")
        return FileResponse(
            path,
            filename=filemeta(c, f)["name"],
            media_type="application/octet-stream",
            headers={"Cache-Control": "private, no-store"},
        )


@router.post("/practice/{item}/favorite")
def favorite(item: int, data: dict, r: Request):
    with db() as c:
        user, _ = identity(c, r)
        require(user)
        release(c, item)
        r.state.audit_target = f"P{item}"
        check(type(data.get("saved")) == bool, "收藏状态无效")
        c.execute(
            "insert or ignore into favorites values(?,?)"
            if data["saved"]
            else "delete from favorites where login=? and item=?",
            (user, item),
        )


def verify(c, event, task, owner, version, mode, value):
    row = c.execute(
        """select id,digest from labs where event=? and task=? and owner=? and version=? and mode=?
        and status='running' and expires>unixepoch()""",
        (event, task, owner, version, mode),
    ).fetchone()
    check(row and online(c), "请先启动有效的练习环境")
    correct = hashlib.sha256(value.encode()).hexdigest() == row[1]
    if correct:
        c.execute("update labs set status='closing' where id=?", (row[0],))
    return correct


@router.post("/practice/{item}/submit")
def submit(item: int, data: dict, r: Request):
    with db() as c:
        user, _ = identity(c, r)
        require(user)
        v, q = release(c, item)
        r.state.audit_target = f"P{item}"
        value = str(data.get("value", "")).strip()
        check(v == data.get("version"), "练习已更新，请刷新")
        check(0 < len(value) <= 512, "请检查答案长度")
        correct = (
            verify(c, 0, item, user, v, "practice", value)
            if q.get("kind")
            else value == q["answer"]
        )
        c.execute(
            "insert into trials(login,item,version,correct) values(?,?,?,?)",
            (user, item, v, correct),
        )
        return correct


def scope(c, r, event, task):
    user, _ = identity(c, r)
    require(user)
    r.state.audit_target = f"赛事 #{event} · 题 {task + 1}" if event else f"P{task}"
    if not event:
        v, q = release(c, task)
        kind = q.get("kind")
        check(kind in APPS, "此题无需环境")
        return user, "practice", v, kind
    _, me, (_, _, phase, _, _), judge = context(c, r, event)
    require(
        active(c, event, me) and not judge and phase in ("比赛中", "封榜中", "复现中")
    )
    require(
        not c.execute(
            "select 1 from staff where event=? and login=?", (event, user)
        ).fetchone()
    )
    row = c.execute(
        "select kind from lab_tasks where event=? and task=?", (event, task)
    ).fetchone()
    check(row, "此题无需环境")
    return me, "review" if phase == "复现中" else "match", 0, row[0]


def queue_note(c, event, mode, now):
    if event and c.execute("select 1 from event_stops where event=?", (event,)).fetchone():
        return "赛事暂停，恢复后继续分配"
    if mode != "match":
        slots = capacity(c, now)
        if slots["active"] and not slots["sharedFree"]:
            return f"比赛预留 {slots['active']} 席，等待共享名额"
    return "正式比赛优先"


def queue_position(c, mode, i):
    return c.execute(
        """select count(*) from labs where status='queued'
            and (id=? or event not in (select event from event_stops))
            and ((mode='match')>? or ((mode='match')=? and id<=?))""",
        (i, mode == "match", mode == "match", i),
    ).fetchone()[0]


def status(c, event, task, owner, mode, v, now, kind):
    c.row_factory = sqlite3.Row
    row = c.execute(
        f"select {FIELDS},material,version from labs where event=? and task=? and owner=? and version=? and mode=? order by id desc limit 1",
        (event, task, owner, v, mode),
    ).fetchone()
    info = dict(row) if row else {"status": "idle"}
    if row and row["status"] == "queued":
        info["position"] = queue_position(c, mode, row["id"])
        info["queueNote"] = queue_note(c, event, mode, now)
    if info["status"] != "running" or info["expires"] <= now or not online(c):
        info.pop("material", None)
    return dict(**info, enabled=bool(available(c, kind)), online=online(c), now=now)


@router.get("/environments")
def mine(r: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    with snapshot() as (c, now):
        user, _ = identity(c, r)
        require(user)
        ready = online(c)
        rows = c.execute(
            f"""select l.id,l.event,l.task,l.owner,l.mode,l.version,l.kind,l.status,
            l.expires,l.renewals,e.title,q.title,ru.mode from labs l
            left join events e on l.event=e.id
            left join rules ru on ru.event=e.id
            left join questions q on l.event=q.event and l.task=q.id and q.deleted=0
            where l.status in {LIVE} and (l.expires is null or l.expires>?)
            and ((l.event=0 and l.owner=?) or (l.event>0 and exists(
            select 1 from members m where m.event=l.event and m.name=l.owner and m.login=?)))
            order by l.id desc""",
            (now, user, user),
        ).fetchall()
        result = []
        for (
            i,
            event,
            task,
            owner,
            mode,
            v,
            kind,
            state,
            expires,
            renewals,
            name,
            title,
            rule,
        ) in rows:
            try:
                if scope(c, r, event, task) != (owner, mode, v, kind):
                    continue
                if not event:
                    title = release(c, task)[1]["title"]
                if not title:
                    continue
            except HTTPException as exc:
                if exc.status_code not in (400, 403, 404):
                    raise
                continue
            position = None
            if state == "queued":
                position = queue_position(c, mode, i)
            result.append(
                dict(
                    id=i,
                    event=event,
                    task=task,
                    title=title,
                    mode=mode,
                    eventName=name,
                    team=owner if rule == "team" else None,
                    status=state,
                    position=position,
                    queueNote=queue_note(c, event, mode, now) if position else None,
                    expires=expires,
                    renewals=renewals,
                )
            )
        return dict(now=now, online=ready, rows=result)


@router.get("/environments/{event}/{task}")
def get_lab(event: int, task: int, r: Request, response: Response):
    with snapshot() as (c, now):
        owner, mode, v, kind = scope(c, r, event, task)
        response.headers["Cache-Control"] = "private, no-store"
        return status(c, event, task, owner, mode, v, now, kind)


@router.post("/environments/{event}/{task}/{action}")
def action(
    event: int,
    task: int,
    action: Literal["start", "renew", "close"],
    r: Request,
    instance: int | None = None,
):
    with db() as c:
        now = sync(c)
        owner, mode, v, kind = scope(c, r, event, task)
        row = c.execute(
            f"select id,task,mode,version,status,renewals,expires from labs where event=? and owner=? and status in {LIVE}",
            (event, owner),
        ).fetchone()
        if instance is not None:
            check(row and row[0] == instance, "环境已变更，请刷新后重试")
        if row:
            check(row[1:4] == (task, mode, v), "已有其他环境，请先关闭或等待回收")
            r.state.audit_target += f" · 实例 #{row[0]}"
        if action == "start":
            check(not event or not c.execute("select 1 from event_stops where event=?", (event,)).fetchone(),
                  "比赛已暂停，暂不能启动新环境")
            check(online(c), "环境服务暂不可用")
            if event:
                check(
                    not c.execute(
                        "select 1 from scores where event=? and task=? and name=? and points>0",
                        (event, task, owner),
                    ).fetchone(),
                    "题目已完成",
                )
            if not row:
                check(available(c, kind), "镜像未安装或已停用")
                i = c.execute(
                    "insert into labs(event,task,owner,mode,version,kind,status) values(?,?,?,?,?,?,'queued')",
                    (event, task, owner, mode, v, kind),
                ).lastrowid
                r.state.audit_target += f" · 实例 #{i}"
        elif action == "renew":
            check(
                row
                and row[4] == "running"
                and row[5] < 2
                and row[6] > now
                and online(c),
                "环境不可续期",
            )
            c.execute(
                "update labs set renewals=renewals+1,expires=expires+900 where id=?",
                (row[0],),
            )
        elif row:
            c.execute("update labs set status='closing' where id=?", (row[0],))
        info = status(c, event, task, owner, mode, v, now, kind)
        record(c, r, 200)
        return info


@router.get("/admin/environments")
def admin(r: Request, response: Response):
    with db() as c:
        _, p = identity(c, r)
        require("管理环境" in p or "查看资源监控" in p)
        response.headers["Cache-Control"] = "private, no-store"
        c.row_factory = sqlite3.Row
        rows = [
            dict(x)
            for x in c.execute(
                f"select {FIELDS} from labs where status in {LIVE} order by (mode='match') desc,id"
            )
        ]
        if "查看资源监控" not in p:
            for x in rows:
                x["cpu"] = x["memory"] = None
        failures = [
            dict(x)
            for x in c.execute(
                f"select {FIELDS} from labs where status='failed' order by id desc limit 5"
            )
        ]
        return dict(
            images=[
                dict(x)
                for x in c.execute("select * from images order by tag")
                if x["tag"] in IMAGES.values()
            ],
            mapping=IMAGES,
            online=online(c),
            limit=LIMIT,
            rows=rows,
            failures=failures,
            apps=APPS,
        )


@router.post("/admin/environments/{i}/close")
def force(i: int, r: Request):
    with db() as c:
        require("管理环境" in identity(c, r)[1])
        check(online(c), "调度离线")
        r.state.audit_target = f"实例 #{i}"
        check(
            c.execute(
                f"update labs set status='closing' where id=? and status in {LIVE}",
                (i,),
            ).rowcount,
            "实例已结束",
        )


@router.post("/admin/images/{tag}")
def toggle_image(tag: str, data: dict, r: Request):
    with db() as c:
        check(online(c), "调度离线")
        require("管理镜像" in identity(c, r)[1])
        r.state.audit_target = tag[:80]
        check(tag in IMAGES.values() and type(data.get("enabled")) == bool, "无效镜像")
        c.execute("update images set enabled=? where tag=?", (data["enabled"], tag))
        return "已启用" if data["enabled"] else "已停用新申请，运行中的实例不受影响"


def authorize_room(c, r, i):
    now = sync(c)
    require(0 < i < 2**63)
    r.state.audit_target = f"实例 #{i}"
    row = c.execute(
        """select event,task,owner,mode,version,kind,expires,material
        from labs where id=? and status='running' and expires>?""",
        (i, now),
    ).fetchone()
    require(row and online(c))
    event, task, owner, mode, v, kind, expires, material = row
    require(scope(c, r, event, task) == (owner, mode, v, kind))
    return c.execute("select pool from runtime").fetchone()[0], kind, expires, material


def exchange(pool, i, path, value=None):
    try:
        return call(pool, i, path, value)
    except (httpx.HTTPError, OSError, ValueError):
        raise HTTPException(503, "应用暂时不可用，请返回题库查看实例状态")


@router.get("/rooms/{i}")
def room(i: int, r: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    with db() as c:
        pool, kind, expires, material = authorize_room(c, r, i)
    problem = exchange(pool, i, "/state") if kind in WEB else dict(material=material)
    return dict(kind=kind, title=APPS[kind], expires=expires, problem=problem)


@router.post("/rooms/{i}/check")
def solve(i: int, data: dict, r: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    with db() as c:
        pool, kind, _, _ = authorize_room(c, r, i)
        require(kind in WEB)
    value = data.get("value")
    check(
        isinstance(value, (str, list)) and len(json.dumps(value)) < 3500,
        "请检查提交格式",
    )
    result = exchange(pool, i, "/check", value)
    with db() as c:
        authorize_room(c, r, i)
    return dict(flag=result.get("flag"))
