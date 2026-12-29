import json, os, re, secrets, zipfile
from pathlib import Path
from fastapi import APIRouter, Request, UploadFile
from fastapi.responses import FileResponse
from .database import db, identity, check, require
from .events import context
from .schedule import sync
from .registration import active
from .questions import manage
from .images import NAMES as APPS

router = APIRouter()
storage = Path(os.getenv("DB", "game.db")).resolve().parent / "storage"


def filemeta(c, f):
    row = c.execute("select filename,size from assets where id=?", (f,)).fetchone()
    check(row, "文件不存在")
    return dict(id=f, name=row[0], size=row[1])


def attachments(c, eid):
    return {
        t: [filemeta(c, f) for f in json.loads(raw)]
        for t, raw in c.execute(
            "select task,files from materials where event=?", (eid,)
        )
    }


def checkfiles(c, user, ids, old):
    check(
        isinstance(ids, list)
        and len(ids) <= 5
        and all(isinstance(i, str) for i in ids)
        and len(set(ids)) == len(ids),
        "最多五个不重复附件",
    )
    for f in ids:
        require(
            f in old
            or c.execute(
                "select 1 from assets where id=? and owner=? and kind='task'", (f, user)
            ).fetchone()
        )


def filename(name):
    name = str(name or "").strip()
    check(
        0 < len(name) <= 128 and not re.search(r'[\\/:*?"<>|\x00-\x1f]', name),
        "文件名不合法",
    )
    return name


def physical(c, f):
    row = c.execute("select source from asset_alias where id=?", (f,)).fetchone()
    return row[0] if row else f


def rename_files(c, user, ids, names):
    if names is None:
        return ids
    check(isinstance(names, list) and len(names) == len(ids), "文件名数量不匹配")
    result = []
    for f, name in zip(ids, names):
        name = filename(name)
        meta = filemeta(c, f)
        if name != meta["name"]:
            check(
                Path(name).suffix.lower() == Path(meta["name"]).suffix.lower(),
                "重命名时请保留文件扩展名",
            )
            alias = secrets.token_hex(20)
            c.execute(
                "insert into assets(id,filename,size,owner,kind) values(?,?,?,?,?)",
                (alias, name, meta["size"], user, "task"),
            )
            c.execute("insert into asset_alias values(?,?)", (alias, physical(c, f)))
            f = alias
        result.append(f)
    return result


@router.post("/files")
def upload(r: Request, file: UploadFile, kind: str = "task", event: int = 0):
    with db() as c:
        user, p = identity(c, r)
        require(user)
        check(kind in ("task", "pdf"), "类型无效")
        if event:
            sync(c)
            _, me, (_, _, phase, _, _), judge = context(c, r, event)
            require(
                (judge and phase in ("草稿", "报名中"))
                if kind == "task"
                else (phase in ("已结束", "复现中") and active(c, event, me))
            )
        else:
            require(kind == "task" and "公共题库" in p)
    name = validate_file(file, kind)
    f = secrets.token_hex(20)
    storage.mkdir(parents=True, exist_ok=True)
    try:
        with (storage / f).open("xb") as dest:
            while chunk := file.file.read(65536):
                dest.write(chunk)
        with db() as c:
            c.execute(
                "insert into assets(id,filename,size,owner,kind) values(?,?,?,?,?)",
                (f, name, file.size, user, kind),
            )
            return filemeta(c, f)
    except Exception:
        (storage / f).unlink(missing_ok=True)
        raise


@router.get("/files/{f}")
def download(f: str, r: Request, event: int = 0, preview: bool = False):
    with db() as c:
        user, p = identity(c, r)
        require(user)
        pdf = False
        if event:
            sync(c)
            _, me, (_, _, phase, _, _), judge = context(c, r, event)
            pdf = bool(
                c.execute(
                    "select 1 from papers where event=? and pdf=? and ((? and status!='草稿') or name=?)",
                    (event, f, judge, me),
                ).fetchone()
            )
            allowed = judge or (
                active(c, event, me) and phase not in ("报名中", "草稿")
            )
            require(
                allowed
                and (
                    pdf
                    or any(
                        f in json.loads(row[0])
                        for row in c.execute(
                            """select files from materials m join questions q on m.event=q.event and m.task=q.id where m.event=? and deleted=0""",
                            (event,),
                        )
                    )
                )
            )
        else:
            require(
                "公共题库" in p
                and any(
                    f in json.loads(row[0])["files"]
                    for row in c.execute(
                        "select body from editions join bank using(version) where id not in (select ref from trash where kind='bank') and item=id and (state='可用' or creator=? or ?='admin')",
                        (user, user),
                    )
                )
            )
        name = filemeta(c, f)["name"]
        source = storage / physical(c, f)
        check(source.is_file(), "文件缺失，请联系管理员")
        return FileResponse(
            source,
            filename=name,
            media_type="application/pdf" if pdf else "application/octet-stream",
            content_disposition_type="inline" if pdf and preview else "attachment",
            headers={
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
            },
        )


def body(c, item):
    row = c.execute(
        "select body,version,state,creator from bank join editions using(version) where id not in (select ref from trash where kind='bank') and id=? and item=id",
        (item,),
    ).fetchone()
    check(row, "题库记录不存在")
    return json.loads(row[0]), row[1], row[2], row[3]


def publish(c, user, data, item=None, trusted=False):
    old, version, _, creator = body(c, item) if item else ({}, 0, None, user)
    require(creator == user or user == "admin")
    check(not item or data.get("version") == version, "其他用户已修改，请刷新后重试")
    state = data.get("state", "可用")
    check(state in ("草稿", "可用", "已归档"), "状态无效")
    q = {
        k: str(data.get(k, "")).strip()
        for k in (
            "category",
            "title",
            "prompt",
            "sample",
            "answer",
            "tags",
            "difficulty",
        )
    }
    kind = data.get("kind", old.get("kind", ""))
    check(isinstance(kind, str) and (not kind or kind in APPS), "请选择内置教学应用")
    q["kind"] = kind
    q["answer"] = (
        "dynamic"
        if kind
        else q["answer"] or ("" if old.get("kind") else old.get("answer", ""))
    )
    q["difficulty"] = q["difficulty"] or "中等"
    for k, n in (
        ("category", 32),
        ("title", 100),
        ("prompt", 5000),
        ("sample", 5000),
        ("answer", 512),
        ("tags", 100),
        ("difficulty", 12),
    ):
        check(
            len(q[k]) <= n and (q[k] or k in ("tags", "sample")),
            "请检查各字段内容与长度",
        )
    pts = str(data.get("points", ""))
    check(
        pts.isdecimal() and len(pts) <= 5 and 1 <= int(pts) <= 10000, "分值为 1–10000"
    )
    q["points"] = int(pts)
    q["files"] = data.get("files", [])
    if not trusted:
        checkfiles(c, user, q["files"], old.get("files", []))
        q["files"] = rename_files(c, user, q["files"], data.get("filenames"))
    if item:
        c.execute("update bank set state=?,version=version+1 where id=?", (state, item))
    else:
        item = c.execute(
            "insert into bank(creator,state,version) values(?,?,1)", (user, state)
        ).lastrowid
    c.execute(
        "insert into editions(item,version,body) values(?,?,?)",
        (item, version + 1, json.dumps(q)),
    )
    if state != "可用":
        c.execute("update releases set online=0 where item=?", (item,))
    return item


@router.get("/bank")
def listing(r: Request):
    with db() as c:
        user, p = identity(c, r)
        require("公共题库" in p)
        result = []
        for item, creator, state, v, raw, at, n in c.execute(
            """select id,creator,state,version,body,at,(select count(*) from origins o where o.item=b.id) from bank b join editions using(version) where id not in (select ref from trash where kind='bank') and id=item order by id desc"""
        ):
            if state != "可用" and user not in ("admin", creator):
                continue
            q = json.loads(raw)
            rel = c.execute(
                "select version,online from releases where item=?", (item,)
            ).fetchone()
            q.update(
                publicVersion=rel[0] if rel and rel[1] else None,
                usedPublicly=bool(rel),
                canPublish="发布练习" in p and user in ("admin", creator),
            )
            del q["answer"]
            q["files"] = [filemeta(c, f) for f in q["files"]]
            result.append(
                dict(
                    **q,
                    id=item,
                    creator=creator,
                    state=state,
                    version=v,
                    updated=at,
                    uses=n,
                    linked=[
                        dict(id=i, title=t, version=v)
                        for i, t, v in c.execute(
                            "select distinct e.id,e.title,o.version from origins o join events e on e.id=o.event where o.item=? and (e.owner=? or ?='admin' or e.id in (select cast(substr(perm,7) as integer) from roles join grants using(role) where login=? and perm like 'event:%'))",
                            (item, user, user, user),
                        )
                    ],
                    canTrash="删除题目" in p and user in ("admin", creator),
                    editable=user in ("admin", creator),
                )
            )
        return result


@router.post("/bank")
def write(data: dict, r: Request):
    with db() as c:
        user, p = identity(c, r)
        require("公共题库" in p)
        return publish(c, user, data, data.get("id"))


def save_event(c, eid, op, data, user, trusted=False, request=None):
    tid = manage(c, eid, op, data)
    if trusted or op == "delete-question":
        c.execute("delete from lab_tasks where event=? and task=?", (eid, tid))
        if trusted and data.get("kind"):
            c.execute("insert into lab_tasks values(?,?,?)", (eid, tid, data["kind"]))
    if trusted:
        c.execute(
            "insert into audit(actor,op,target) values(?,?,?)",
            (user, op, f"{eid}:{tid}"),
        )
    elif request is not None:
        from .audit import record

        request.state.audit_target = f"{eid}:{tid}"
        record(c, request, 200)
    c.execute("insert or ignore into staff values(?,?)", (eid, user))
    if op == "delete-question":
        c.execute("delete from materials where event=? and task=?", (eid, tid))
        c.execute("delete from origins where event=? and task=?", (eid, tid))
    elif "files" in data:
        ids = data["files"]
        if not trusted:
            checkfiles(
                c, user, ids, [f["id"] for f in attachments(c, eid).get(tid, [])]
            )
            ids = rename_files(c, user, ids, data.get("filenames"))
        c.execute(
            "insert or replace into materials values(?,?,?)",
            (eid, tid, json.dumps(ids)),
        )
    return (
        tid if trusted else ("题目已删除" if op == "delete-question" else "题目已保存")
    )


@router.post("/bank/{eid}/transfer")
def transfer(eid: int, data: dict, r: Request):
    with db() as c:
        sync(c)
        user, _, (_, _, phase, _, _), judge = context(c, r, eid)
        require(judge and "公共题库" in identity(c, r)[1])
        check(phase in ("草稿", "报名中"), "开赛后题目已锁定")
        if data.get("save") is not None:
            tid = data["save"]
            row = c.execute(
                "select category,title,points,prompt,sample,answer from questions where event=? and id=? and deleted=0",
                (eid, tid),
            ).fetchone()
            check(row, "题目不存在")
            q = dict(zip("category title points prompt sample answer".split(), row))
            q["files"] = [f["id"] for f in attachments(c, eid).get(tid, [])]
            q["state"] = "草稿"
            app = c.execute(
                "select kind from lab_tasks where event=? and task=?", (eid, tid)
            ).fetchone()
            q["kind"] = app[0] if app else ""
            saved = publish(c, user, q, trusted=True)
            c.execute("insert into saved_sources values(?,?,?)", (saved, eid, tid))
            return "已存为题库草稿"
        items = data.get("items")
        check(
            isinstance(items, list) and 0 < len(items) <= 100, "请选择 1 至 100 道题目"
        )
        for entry in items:
            item = entry["id"]
            q, v, state, creator = body(c, item)
            check(
                not c.execute(
                    "select 1 from releases where item=?", (item,)
                ).fetchone(),
                "此题曾公开练习，不能用于正式比赛",
            )
            check(
                state == "可用" and v == entry["version"],
                "题目已更新或归档，请刷新题库",
            )
            tid = entry.get("task")
            if tid is not None:
                check(
                    c.execute(
                        "select 1 from origins where event=? and task=? and item=?",
                        (eid, tid, item),
                    ).fetchone(),
                    "来源不一致",
                )
                q["task"] = tid
            else:
                check(
                    not c.execute(
                        "select 1 from origins where event=? and item=?", (eid, item)
                    ).fetchone(),
                    "已选入该题",
                )
            check(
                not c.execute(
                    "select 1 from members where event=? and login=?", (eid, creator)
                ).fetchone(),
                "出题人已报名本场比赛",
            )
            task = save_event(
                c,
                eid,
                "edit-question" if tid is not None else "add-question",
                q,
                user,
                True,
            )
            c.execute(
                "insert or replace into origins values(?,?,?,?)", (eid, task, item, v)
            )
            c.execute("insert or ignore into staff values(?,?)", (eid, creator))
        return "已更新赛事题目"


def validate_file(file, kind):
    name = filename(file.filename)
    ext = Path(name).suffix.lower()
    limit = (10 if kind == "pdf" else 30) * 1024**2
    check(file.size and file.size <= limit, "文件为空或超出限制")
    head = file.file.read(24)
    file.file.seek(0)
    signatures = {
        ".png": b"\x89PNG\r\n\x1a\n",
        ".jpg": b"\xff\xd8\xff",
        ".jpeg": b"\xff\xd8\xff",
        ".pdf": b"%PDF-",
        ".pcap": (
            b"\xd4\xc3\xb2\xa1",
            b"\xa1\xb2\xc3\xd4",
            b"\x4d\x3c\xb2\xa1",
            b"\xa1\xb2\x3c\x4d",
        ),
    }
    check(kind != "pdf" or ext == ".pdf", "报告只支持 PDF")
    if ext in (".txt", ".csv"):
        import codecs

        decoder = codecs.getincrementaldecoder("utf-8")()
        try:
            while chunk := file.file.read(65536):
                check(b"\0" not in chunk, "需要文本文件")
                decoder.decode(chunk)
            decoder.decode(b"", final=True)
        except UnicodeError:
            check(False, "请上传 UTF-8 文本")
    elif ext == ".zip":
        try:
            with zipfile.ZipFile(file.file) as archive:
                entries = archive.infolist()
                check(
                    len(entries) <= 2000
                    and sum(i.file_size for i in entries) <= 256 * 1024**2,
                    "压缩包展开后过大或条目过多",
                )
                for i in entries:
                    path = i.filename.replace(chr(92), "/")
                    check(
                        not path.startswith("/")
                        and ":" not in path
                        and ".." not in path.split("/")
                        and (i.external_attr >> 28) != 10,
                        "压缩包内含不安全路径或链接",
                    )
        except (zipfile.BadZipFile, UnicodeError, ValueError):
            check(False, "无效 ZIP")
    else:
        check(
            ext in signatures and head.startswith(signatures[ext]),
            "文件类型不支持或内容不符",
        )
    file.file.seek(0)
    return name
