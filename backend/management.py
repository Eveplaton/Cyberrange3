import csv, io, json, zipfile, secrets, hashlib
from pathlib import Path
from fastapi import APIRouter, Request, UploadFile, HTTPException, Response
from .database import db, identity, require, check
from .events import context, metadata
from .library import body, publish, storage, validate_file, filename
from .schedule import sync
from .training import LIVE
from .images import available

router = APIRouter()


def audit(r, op, target):
    r.state.operation = op
    r.state.audit_target = str(target)[:140]


def scalar(c, sql, *args):
    return c.execute(sql, args).fetchone()[0]


def linkCount(c, kind, i):
    return scalar(
        c,
        "select count(*) from members where event=?"
        if kind == "event"
        else "select count(*) from origins where item=?",
        i,
    )


def saveTrash(c, user, kind, i, title, state):
    c.execute(
        "insert into trash(kind,ref,title,previous,actor) values(?,?,?,?,?)",
        (kind, i, title, state, user),
    )
    c.execute(
        "update labs set status='closing' where "
        + ("event=?" if kind == "event" else "event=0 and task=?")
        + f" and status in {LIVE}",
        (i,),
    )


def modify(c, r, rows, action, category=""):
    user, p = identity(c, r)
    require("公共题库" in p)
    check(
        isinstance(rows, list)
        and 0 < len(rows) <= 100
        and all(isinstance(x, dict) and type(x.get("id")) == int for x in rows),
        "选择 1–100 道题",
    )
    check(action in ("trash", "archive", "category", "copy"), "操作无效")
    audit(r, "bank-" + action, ",".join(str(x["id"]) for x in rows))
    for x in rows:
        i = x["id"]
        q, v, state, creator = body(c, i)
        require(user in ("admin", creator))
        check(v == x.get("version"), "版本已变化，请刷新")
        online = scalar(c, "select count(*) from releases where item=? and online=1", i)
        if action == "trash":
            require("删除题目" in p)
            check(
                not online or x.get("confirm") == q["title"],
                "请输入已发布题目的完整标题",
            )
            saveTrash(c, user, "bank", i, q["title"], state)
            c.execute("update releases set online=0 where item=?", (i,))
        elif action == "copy":
            q.update(title=q["title"][:92] + " · 副本", state="草稿")
            new = publish(c, user, q, trusted=True)
            if scalar(c, "select count(*) from releases where item=?", i):
                c.execute("insert into releases values(?,1,0,unixepoch())", (new,))
            c.execute(
                "insert into saved_sources select ?,event,task from saved_sources where item=?",
                (new, i),
            )
        else:
            check(action in ("archive", "category"), "操作无效")
            q.update(id=i, state="已归档" if action == "archive" else state, version=v)
            if action == "category":
                q["category"] = category
            publish(c, user, q, i, trusted=True)
            if action == "archive":
                c.execute(
                    f"update labs set status='closing' where event=0 and task=? and status in {LIVE}",
                    (i,),
                )
    return "已处理 " + str(len(rows)) + " 道题"


@router.post("/v1/bank/{item}/trash")
def deleteItem(item: int, data: dict, r: Request):
    with db() as c:
        return modify(c, r, [{**data, "id": item}], "trash")


@router.post("/v1/bank/batch")
def batch(data: dict, r: Request):
    with db() as c:
        return modify(
            c,
            r,
            data.get("rows"),
            str(data.get("action")),
            str(data.get("category", "")).strip(),
        )


@router.get("/events/{eid}/impact")
def impact(eid: int, r: Request):
    with db() as c:
        require(context(c, r, eid)[3])
        return dict(
            members=linkCount(c, "event", eid),
            labs=scalar(
                c, f"select count(*) from labs where event=? and status in {LIVE}", eid
            ),
            scores=scalar(c, "select count(*) from scores where event=?", eid),
        )


@router.post("/events/{eid}/trash")
def dropEvent(eid: int, data: dict, r: Request):
    with db() as c:
        audit(r, "event-trash", eid)
        sync(c)
        u, _, (title, _, phase, _, _), judge = context(c, r, eid)
        require(judge and "删除赛事" in identity(c, r)[1])
        check(
            phase in ("草稿", "报名中", "已结束", "复现中"),
            "进行中或封榜中的赛事不能删除",
        )
        check(data.get("confirm") == title, "请输入完整赛事名称")
        saveTrash(c, u, "event", eid, title, phase)
        c.execute("update invites set revoked=1 where event=? and used is null", (eid,))
        return "赛事已移入回收站"


@router.get("/admin/trash")
def trash(r: Request):
    with db() as c:
        u, p = identity(c, r)
        require("管理回收站" in p)
        return [
            dict(
                id=i,
                kind=k,
                ref=n,
                title=t,
                state=s,
                actor=a,
                at=at,
                links=linkCount(c, k, n),
            )
            for i, k, n, t, s, a, at in c.execute(
                "select * from trash order by id desc"
            )
            if canRestore(c, u, p, k, n)
        ]


def canRestore(c, u, p, k, i):
    if u == "admin":
        return True
    if k == "bank":
        return (
            "公共题库" in p
            and "删除题目" in p
            and scalar(c, "select creator from bank where id=?", i) == u
        )
    return "删除赛事" in p and (
        scalar(c, "select owner from events where id=?", i) == u
        or c.execute(
            "select 1 from roles join grants using(role) where login=? and perm=?",
            (u, f"event:{i}"),
        ).fetchone()
    )


@router.post("/admin/trash/{tid}/restore")
def restore(tid: int, r: Request):
    with db() as c:
        u, p = identity(c, r)
        require("管理回收站" in p)
        row = c.execute(
            "select kind,ref,previous from trash where id=?", (tid,)
        ).fetchone()
        check(row, "记录已恢复")
        k, i, prev = row
        audit(r, "restore", f"{k} #{i}")
        require(canRestore(c, u, p, k, i))
        if k == "event":
            check(
                prev in ("已结束", "复现中")
                or not c.execute(
                    "select 1 from origins join releases on origins.item=releases.item where event=? and online=1",
                    (i,),
                ).fetchone(),
                "关联题目已发布练习，请先下架",
            )
            state = "草稿" if prev in ("报名中", "草稿") else "已结束"
            c.execute("update events set phase=? where id=?", (state, i))
            if state == "草稿":
                c.execute("delete from schedules where event=?", (i,))
                c.execute("delete from event_stops where event=?", (i,))
                c.execute("update rules set until_at=null where event=?", (i,))
        c.execute("delete from trash where id=?", (tid,))
        return "已恢复，请检查发布状态与赛程"


@router.post("/events/{eid}/duplicate")
def duplicate(eid: int, r: Request, data: dict):
    with db() as c:
        u, _, (_, description, _, _, _), judge = context(c, r, eid)
        require(judge and "创建赛事" in identity(c, r)[1])
        audit(r, "duplicate", eid)
        title, _ = metadata(data, c)
        check(
            not c.execute(
                "select 1 from origins o join releases r on o.item=r.item where o.event=?",
                (eid,),
            ).fetchone(),
            "含公开练习来源，不允许复制到新赛事",
        )
        n = c.execute(
            "insert into events(title,description,phase,owner) values(?,?,'草稿',?)",
            (title, description, u),
        ).lastrowid
        c.execute(
            "insert into rules select ?,mode,minimum,maximum,capacity,manual,late,null,hours,null,0 from rules where event=?",
            (n, eid),
        )
        c.execute(
            "insert into event_options select ?,ttl,tools from event_options where event=?",
            (n, eid),
        )
        c.execute(
            "insert into questions select ?,id,category,title,points,prompt,sample,answer,0 from questions where event=? and deleted=0",
            (n, eid),
        )
        for table, cols in [
            ("materials", "task,files"),
            ("lab_tasks", "task,kind"),
            ("origins", "task,item,version"),
        ]:
            c.execute(
                f"insert into {table} select ?,{cols} from {table} where event=? and task in (select id from questions where event=?)",
                (n, eid, n),
            )
        c.execute("insert into staff select ?,login from staff where event=?", (n, eid))
        return n


fields = "title category difficulty points prompt sample answer tags kind files".split()


@router.get("/v1/bank/templates/{fmt}")
def template(fmt: str, r: Request):
    with db() as c:
        require({"批量导入", "公共题库"} <= identity(c, r)[1])
    row = dict.fromkeys(fields, "")
    row.update(
        title="示例题",
        category="Misc",
        points=100,
        prompt="请根据示例作答",
        answer="example-only",
        difficulty="简单",
    )
    if fmt == "csv":
        f = io.StringIO()
        w = csv.DictWriter(f, fields)
        w.writeheader()
        w.writerow(row)
        raw = f.getvalue().encode("utf-8-sig")
    elif fmt == "json":
        raw = json.dumps([row], ensure_ascii=False, indent=2).encode()
    else:
        check(fmt == "zip", "模板不存在")
        f = io.BytesIO()
        with zipfile.ZipFile(f, "w") as z:
            row["files"] = ["attachments/01/example.txt"]
            z.writestr(row["files"][0], "Cyberrange")
            z.writestr(
                "questions.json", json.dumps([row], ensure_ascii=False, indent=2)
            )
        raw = f.getvalue()
    return Response(
        raw,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="questions.{fmt}"'},
    )


def parse(file):
    check(file.size and file.size <= 30 * 1024**2, "上传文件上限 30 MB")
    f = file.file
    digest = (
        hashlib.file_digest(f, "sha256").hexdigest()
        if hasattr(hashlib, "file_digest")
        else hashlib.sha256(f.read()).hexdigest()
    )
    f.seek(0)
    ext = Path(file.filename or "").suffix.lower()
    archive = None
    files = set()
    if ext == ".zip":
        archive = zipfile.ZipFile(f)
        items = archive.infolist()
        check(
            len(items) <= 1000 and sum(i.file_size for i in items) <= 100 * 1024**2,
            "压缩包展开后超过 100 MB 或条目过多",
        )
        for i in items:
            path = i.filename
            check(
                not i.flag_bits & 1
                and (i.external_attr >> 28) != 10
                and not path.startswith("/")
                and not set(path.split("/")) & {"..", "."}
                and "\\" not in path
                and ":" not in path,
                "压缩包路径、链接或加密类型无效",
            )
            if i.is_dir():
                continue
            check(
                path not in files
                and (
                    path in ("questions.csv", "questions.json")
                    or path.startswith("attachments/")
                ),
                "压缩包目录或文件名不符合模板",
            )
            files.add(path)
        manifest = files & {"questions.csv", "questions.json"}
        check(len(manifest) == 1, "根目录需且仅需一个 questions.json 或 questions.csv")
        name = manifest.pop()
        files.remove(name)
        ext = Path(name).suffix
        check(archive.getinfo(name).file_size <= 4 * 1024**2, "清单最大 4 MB")
        raw = archive.read(name)
    else:
        check(
            ext in (".csv", ".json") and file.size <= 4 * 1024**2,
            "请选择 4 MB 以内 CSV、JSON 或 30 MB 以内 ZIP",
        )
        raw = f.read()
    text = raw.decode("utf-8-sig")
    if ext == ".csv":
        reader = csv.DictReader(io.StringIO(text), strict=True)
        check(
            reader.fieldnames and len(set(reader.fieldnames)) == len(reader.fieldnames),
            "CSV 表头为空或重复",
        )
        rows = []
        for row in reader:
            rows.append(row)
            check(len(rows) <= 100, "单次最多 100 题")
    else:
        rows = json.loads(text)
    check(type(rows) == list and 1 <= len(rows) <= 100, "需要 1–100 题")
    return digest, rows, archive, files


@router.post("/v1/bank/import/{mode}")
def ingest(mode: str, file: UploadFile, r: Request):

    return process(mode, file, r, r.headers.get("x-batch", ""))


def process(mode, file, r, token):
    audit(
        r, "import-" + mode if mode in ("preview", "confirm") else "import", "公共题库"
    )
    with db() as c:
        require({"公共题库", "批量导入"} <= identity(c, r)[1])
    check(mode in ("preview", "confirm"), "请求无效")
    created = []
    try:
        digest, rows, z, files = parse(file)
        with db() as c:
            user, p = identity(c, r)
            require({"公共题库", "批量导入"} <= p)
            commit = mode == "confirm"
            c.execute("delete from batches where expires<=unixepoch()")
            if commit:
                check(
                    c.execute(
                        "delete from batches where token=? and actor=? and hash=?",
                        (token, user, digest),
                    ).rowcount,
                    "文件已改变、预览失效或已导入",
                )
            existing = {
                json.loads(q)["title"].casefold()
                for (q,) in c.execute(
                    "select body from editions join bank using(version) where item=id"
                )
            }
            output = []
            used = set()
            c.execute("savepoint validate_import")
            for idx, row in enumerate(rows, 1):
                check(
                    isinstance(row, dict) and not set(row) - set(fields),
                    f"第 {idx} 题字段错误，请使用模板",
                )
                try:
                    check(
                        all(
                            isinstance(v, str)
                            or (k == "points" and type(v) == int)
                            or (k == "files" and type(v) == list)
                            for k, v in row.items()
                        ),
                        "字段类型错误",
                    )
                    title = row.get("title", "").strip()
                    check(title.casefold() not in existing, "题名重复")
                    existing.add(title.casefold())
                    kind = row.get("kind")
                    if kind:
                        from .images import NAMES

                        check(
                            kind in NAMES and available(c, kind),
                            "动态题型不存在或镜像不可用",
                        )
                    paths = row.get("files") or []
                    if isinstance(paths, str):
                        paths = paths.split(";")
                    check(
                        len(paths) <= 5
                        and all(type(x) == str and x in files for x in paths)
                        and len(set(paths)) == len(paths),
                        "附件路径不匹配或数量超过 5",
                    )
                    ids = []
                    for path in paths:
                        check(path not in used, "附件不可跨题复用")
                        used.add(path)
                        check(not path.lower().endswith(".zip"), "禁止嵌套压缩包")
                        with z.open(path) as stream:
                            name = validate_file(
                                UploadFile(
                                    stream,
                                    filename=Path(path).name,
                                    size=z.getinfo(path).file_size,
                                ),
                                "task",
                            )
                            fid = secrets.token_hex(20)
                            if commit:
                                import shutil

                                storage.mkdir(exist_ok=True)
                                dest = storage / fid
                                with dest.open("xb") as out:
                                    created.append(dest)
                                    shutil.copyfileobj(stream, out, 65536)
                            ids.append(fid)
                            c.execute(
                                "insert into assets(id,filename,size,owner,kind) values(?,?,?,?,?)",
                                (fid, name, z.getinfo(path).file_size, user, "task"),
                            )
                    publish(c, user, {**row, "state": "草稿", "files": ids})
                    output.append(
                        dict(
                            title=title,
                            prompt=row["prompt"],
                            difficulty=row.get("difficulty", "中等"),
                            category=row["category"],
                            points=row["points"],
                            files=len(paths),
                            kind=kind,
                        )
                    )
                except HTTPException as e:
                    raise HTTPException(400, f"第 {idx} 题 · {e.detail}") from e
            check(files == used, "存在未引用附件")
            if not commit:
                c.execute("rollback to validate_import")
                token = secrets.token_urlsafe(24)
                c.execute(
                    "insert into batches values(?,?,?,unixepoch()+900)",
                    (token, user, digest),
                )
            audit(r, "import-" + mode, f"{len(rows)} 题")
            return dict(rows=output, token="" if commit else token)
    except Exception as e:
        for path in created:
            path.unlink(missing_ok=True)
        if isinstance(
            e,
            (
                ValueError,
                zipfile.BadZipFile,
                NotImplementedError,
                csv.Error,
                RecursionError,
                EOFError,
            ),
        ):
            raise HTTPException(400, "文件格式、压缩内容或 UTF-8 编码有误") from e
        raise
