import sqlite3, json
from fastapi import APIRouter, Request, Response
from .database import db, identity, check, require
from .training import online, LIVE, FIELDS
from .management import audit, scalar
from .images import mapping, IMAGES, NAMES, WEB
from .readiness import LIMIT, capacity

router = APIRouter()
perms = {"管理环境", "查看资源监控", "管理镜像", "查看拓扑"}


def items(c, query, *args):
    return [dict(row) for row in c.execute(query, args)]


def inventory(c):
    tags = mapping(c)
    sources = {}
    for i, title, kind in c.execute(
        "select id,json_extract(body,'$.title'),json_extract(body,'$.kind') from bank join editions using(version) where id=item and id not in (select ref from trash where kind='bank')"
    ):
        if kind in tags:
            sources.setdefault(tags[kind], []).append(f"P{i} · {title}")
    for e, t, k in c.execute(
        "select event,task,kind from lab_tasks where event not in (select ref from trash where kind='event')"
    ):
        if k in tags:
            sources.setdefault(tags[k], []).append(f"赛事 {e} / 题 {t}")
    rows = items(
        c,
        """select t.tag,i.enabled,i.present,i.image_id,d.size,d.digest,d.compatible,d.seen from
 (select tag from images union select tag from inventory) t left join images i using(tag) left join inventory d using(tag) order by t.tag""",
    )
    for x in rows:
        tag = x["tag"]
        x.update(
            kinds=[k for k in tags if tags[k] == tag],
            builtin=tag in IMAGES.values(),
            compatible=json.loads(x["compatible"] or "[]"),
            refs=sources.get(tag, []),
            running=scalar(
                c,
                "select count(*) from launches join labs using(id) where status in ('starting','running','closing') and tag=?",
                tag,
            ),
        )
    return rows


def instances(c, p):
    tags = mapping(c)
    rows = items(
        c,
        f"select {FIELDS},version from labs where status in {LIVE} or id in (select id from labs where status in ('closed','failed') order by id desc limit 40) order by id desc",
    )
    for x in rows:
        i = x["id"]
        launch = c.execute("select tag from launches where id=?", (i,)).fetchone()
        event, task = x["event"], x["task"]
        if event:
            info = c.execute(
                "select e.title,q.title from events e join questions q on e.id=q.event where e.id=? and q.id=?",
                (event, task),
            ).fetchone()
        else:
            info = c.execute(
                "select '自主练习',json_extract(body,'$.title') from editions where item=? and version=?",
                (task, x["version"]),
            ).fetchone()
        if p.intersection({"管理环境", "查看资源监控"}):
            assigned = c.execute("select node from placements where id=?", (i,)).fetchone()
            x["node"] = assigned[0] if assigned else ("—" if x["status"] == "queued" else "local")
        x.update(
            tag=launch[0] if launch else tags.get(x["kind"]),
            eventName=info[0] if info else "历史记录",
            title=info[1] if info else NAMES.get(x["kind"]),
            access="Unix Socket" if x["kind"] in WEB else "离线题面",
        )
        if not "查看资源监控" in p:
            x.update(memory=None, cpu=None)
        if not p.intersection({"管理环境", "查看资源监控"}):
            x["owner"] = "—"
    return rows


@router.get("/resources")
@router.get("/containers")
@router.get("/images")
@router.get("/topology")
def snapshot(r: Request, response: Response):
    with db(readonly=True) as c:
        _, p = identity(c, r)
        path = r.url.path.split("/")[-1]
        require(
            p.intersection(
                {
                    "topology": {"查看拓扑"},
                    "images": {"管理镜像", "查看资源监控"},
                    "containers": {"管理环境", "查看资源监控"},
                }.get(path, perms)
            )
        )
        c.row_factory = sqlite3.Row
        response.headers["Cache-Control"] = "no-store"
        row = c.execute("select at,data from snapshots where id=1").fetchone()
        data = json.loads(row[1]) if row else {}
        topology = "查看拓扑" in p
        stats = "查看资源监控" in p
        images = bool(p.intersection({"管理镜像", "查看资源监控"}))
        rows = (
            instances(c, p)
            if p.intersection({"查看拓扑", "管理环境", "查看资源监控"})
            else []
        )
        nodes = data.pop("nodes", {})
        for x in rows:
            node = nodes.get(str(x["id"]))
            if node and (topology or stats or "管理环境" in p):
                x.update(node)
        return dict(
            now=scalar(c, "select unixepoch()"),
            at=row[0] if row else 0,
            online=online(c),
            limit=LIMIT,
            policy=capacity(c, scalar(c, "select unixepoch()")),
            nodes=items(c, """select w.name,w.capacity,w.drain,
                (w.ready and w.seen>=unixepoch()-40) as online,
                (select count(*) from labs l left join placements p on p.id=l.id
                 where coalesce(p.node,'local')=w.name and l.status in ('running','starting','closing')) as occupied
                from workers w order by w.name!='local',w.name""")
                if p.intersection({"管理环境", "查看资源监控"}) else [],
            stats=data if stats else {},
            images=inventory(c) if images else [],
            apps=NAMES,
            rows=rows,
            kinds=mapping(c),
            tasks=items(c, "select * from operations order by id desc limit 10")
            if images
            else [],
            history=items(c, "select * from telemetry where minute>unixepoch()/60-1440 order by minute")
            if stats
            else [],
            recent=items(
                c,
                "select at,op,target from audit where op like 'lab-%' order by rowid desc limit 12",
            )
            if stats
            else [],
            bank=scalar(
                c,
                "select count(*) from bank where id not in (select ref from trash where kind='bank')",
            )
            if "公共题库" in p
            else None,
        )


@router.post("/images/register")
def register(data: dict, r: Request):
    with db() as c:
        user, p = identity(c, r)
        require("管理镜像" in p)
        check(online(c), "Worker 离线")
        op = data.get("action", "register")
        check(op in ("register", "refresh", "toggle", "unregister"), "操作无效")
        tag = str(data.get("tag", "")) if op != "refresh" else ""
        kind = str(data.get("kind", "")) if tag else ""
        audit(r, "image-" + op, tag or "镜像清单")
        check(
            not c.execute(
                "select 1 from operations where state='pending' and (tag=? or kind=?)",
                (tag, kind),
            ).fetchone(),
            "已有任务排队",
        )
        digest = ""
        if op != "refresh":
            c.row_factory = sqlite3.Row
            x = next((x for x in inventory(c) if x["tag"] == tag), None)
            check(x, "未登记或不在允许范围")
            if op == "toggle":
                check(
                    x["enabled"] != None and type(data.get("enabled")) == bool,
                    "状态无效",
                )
                c.execute(
                    "update images set enabled=? where tag=?", (data["enabled"], tag)
                )
                return "已更新"
            if op == "unregister":
                check(
                    not (x["builtin"] or x["running"] or x["refs"] or x["kinds"]),
                    "内置镜像或存在引用，不可取消登记",
                )
                c.execute("delete from images where tag=?", (tag,))
                return "已取消登记，未删除宿主机文件"
            digest = x["digest"]
            check(
                kind in x["compatible"] and digest and data.get("digest") == digest,
                "镜像变化或接口不匹配",
            )
            check(
                not x["running"]
                and not c.execute(
                    f"select 1 from labs where kind=? and status in {LIVE}", (kind,)
                ).fetchone(),
                "存在活动实例，请稍后绑定",
            )
        c.execute(
            "insert into operations(actor,action,tag,kind,digest) values(?,?,?,?,?)",
            (user, op, tag, kind, digest),
        )
        return "已提交 Worker 校验"


@router.post("/containers/{i}/actions")
def actions(i: int, data: dict, r: Request):
    with db() as c:
        require("管理环境" in identity(c, r)[1])
        check(online(c), "Worker 离线")
        op = data.get("action")
        ids = data.get("ids", [i])
        check(
            isinstance(ids, list)
            and 0 < len(ids) <= 100
            and i == ids[0]
            and all(type(x) == int and 0 < x < 2**63 for x in ids),
            "实例选择无效",
        )
        check(op in ("close", "cancel", "extend"), "操作无效")
        audit(r, "lab-" + op, ",".join(map(str, ids)))
        for n in ids:
            if op == "extend":
                ok = c.execute(
                    "update labs set expires=expires+900 where id=? and status='running' and expires>unixepoch() and expires<=unixepoch()+6300",
                    (n,),
                ).rowcount
            else:
                ok = c.execute(
                    "update labs set status='closing' where id=? and status in "
                    + ("('queued')" if op == "cancel" else LIVE),
                    (n,),
                ).rowcount
            check(ok, "实例状态已变化或剩余时间超限，整批未执行")
        return "已提交操作"


@router.post("/node-drain")
def drain(data: dict, r: Request):
    with db() as c:
        _, p = identity(c, r)
        require("管理环境" in p)
        name, value = data.get("name"), data.get("drain")
        check(isinstance(name, str) and name != "local" and type(value) is bool, "仅可维护扩展节点")
        check(c.execute("update workers set drain=? where name=?", (value, name)).rowcount, "节点不存在")
        audit(r, "node-drain", name + (" 暂停接单" if value else " 恢复接单"))
        return "节点已暂停接单，运行实例保留" if value else "已允许节点接单"


@router.post("/reservation")
def reservation(data: dict, r: Request):
    with db() as c:
        _, p = identity(c, r)
        require("管理环境" in p)
        n = data.get("reserve")
        check(type(n) is int and 0 <= n <= LIMIT, f"预留数量应为 0 至 {LIMIT}")
        c.execute("insert or replace into lab_policy values(1,?)", (n,))
        audit(r, "lab-reserve", f"比赛预留 {n}/{LIMIT}")
        return "已更新比赛预留，不会中断运行中的实例"
