import tempfile, zipfile
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from .database import check, require, db
from .events import context
from .registration import rules, active
from .schedule import sync
from .library import storage

router = APIRouter()


def overview(c, eid, me, judge):
    return [
        dict(zip("id name task actor status note until at".split(), row))
        for row in c.execute(
            """
    select id,name,task,actor,status,note,until_at,at from papers where id in
    (select max(id) from papers where event=? and ((? and status!='草稿') or name=?) group by task,name) order by id desc""",
            (eid, judge, me),
        )
    ]


def scope(c, r, eid):
    now = sync(c)
    user, me, (_, _, phase, _, _), judge = context(c, r, eid)
    require(user and (judge or active(c, eid, me)))
    check(phase in ("已结束", "复现中"), "比赛结束后开放报告")
    return now, user, me, judge


@router.get("/reports/{eid}")
def history(eid: int, task: int, name: str, r: Request):
    with db() as c:
        _, _, me, judge = scope(c, r, eid)
        require(judge or name == me)
        return [
            dict(zip("id actor body pdf status note until at".split(), row))
            for row in c.execute(
                """select id,actor,body,pdf,status,note,until_at,at from papers where event=? and name=? and task=? and (status!='草稿' or name=?) order by id desc""",
                (eid, name, task, me),
            )
        ]


@router.post("/reports/{eid}")
def change(eid: int, r: Request, data: dict):
    with db() as c:
        now, user, me, judge = scope(c, r, eid)
        name = data.get("name")
        task = data.get("task")
        status = data.get("status")
        check(type(task) == int and isinstance(name, str), "请选择对应的报告")
        require(judge or name == me)
        check(
            c.execute(
                "select 1 from scores where event=? and name=? and task=? and points>0 and practice=0",
                (eid, name, task),
            ).fetchone(),
            "仅限正式解出的题目",
        )
        prev = c.execute(
            "select id,status,body,pdf,until_at from papers where event=? and name=? and task=? order by id desc limit 1",
            (eid, name, task),
        ).fetchone()
        last, state, text, pdf, until = prev or (0, "", None, None, None)
        check(data.get("version") == last, "报告已更新，请关闭后重新打开")
        note = ""
        if judge:
            check(
                state == "待评审" and status in ("已通过", "已退回"), "请选择待评审报告"
            )
            note = str(data.get("note", "")).strip()
            check(
                len(note) <= 2000 and (note or status == "已通过"),
                "退回时请填写评语，最多 2000 字",
            )
            if status == "已退回":
                until = data.get("until")
                check(
                    type(until) == int and now < until < 32503680000,
                    "请填写补交截止时间",
                )
        else:
            info = rules(c, eid)
            check(status in ("待评审", "草稿") and state != "已通过", "报告已锁定")
            check(now < (until or info["ended"] + info["hours"] * 3600), "已过截止时间")
            if status == "待评审":
                require(
                    c.execute(
                        "select 1 from entries where event=? and name=? and captain=?",
                        (eid, me, user),
                    ).fetchone()
                )
            else:
                check(state != "待评审", "待评审报告须由队长直接重新提交")
            text = str(data.get("body", "")).strip()
            f = data.get("pdf")
            check(
                bool(text) != bool(f) and len(text) <= 50000,
                "请填写 Markdown 或上传 PDF，正文最多 50000 字",
            )
            if f:
                require(
                    f == pdf
                    or c.execute(
                        "select 1 from assets where id=? and kind='pdf' and owner=?",
                        (f, user),
                    ).fetchone()
                )
            pdf = f
        c.execute(
            "insert into papers(event,name,task,actor,body,pdf,status,note,until_at) values(?,?,?,?,?,?,?,?,?)",
            (eid, name, task, user, text, pdf, status, note, until),
        )
        return status


@router.get("/reports/{eid}/export")
def export(eid: int, r: Request, group: str = "task"):
    with db() as c:
        _, _, me, judge = scope(c, r, eid)
        require(judge)
        ids = [x["id"] for x in overview(c, eid, me, True)]
        check(ids, "暂无已提交的报告")
    out = tempfile.TemporaryFile()
    with zipfile.ZipFile(out, "w", allowZip64=True) as z:
        for i in ids:
            with db() as c:
                name, task, text, pdf = c.execute(
                    "select name,task,body,pdf from papers where id=?", (i,)
                ).fetchone()
            stem = f"{name}/Q{task + 1}" if group == "team" else f"Q{task + 1}/{name}"
            if pdf:
                z.write(storage / pdf, stem + ".pdf")
            else:
                z.writestr(stem + ".md", text)
    out.seek(0)

    def stream():
        with out:
            while buf := out.read(65536):
                yield buf

    return StreamingResponse(
        stream(),
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename=reports-{eid}.zip"},
    )
