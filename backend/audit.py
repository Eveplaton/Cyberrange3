"""Application audit. Never read request bodies, query strings or headers here."""

import logging
import sqlite3
from typing import Literal
from fastapi import APIRouter, Request, Query, Response
from starlette.concurrency import run_in_threadpool
from .database import db, identity, require

router = APIRouter()
ACCESS = {"register", "login", "logout", "add", "toggle", "role", "assign"}
EVENT = {
    "create",
    "join",
    "issue",
    "revoke",
    "transfer-captain",
    "disband",
    "solo",
    "apply",
    "withdraw",
    "approve",
    "reject",
    "leave",
    "submit",
    "edit",
    "phase",
    "pause",
    "resume",
    "extend",
    "notice",
    "remove",
    "add-question",
    "edit-question",
    "delete-question",
}
ROUTES = {
    "/api/wagner/chat": "wagner-chat",
    "/api/wagner/delete": "wagner-delete",
    "/api/practice/{item}/coach": "practice-coach",
    "/api/practice/{item}/publish": "release",
    "/api/practice/{item}/submit": "practice",
    "/api/practice/{item}/favorite": "favorite",
    "/api/admin/images/{tag}": "image-toggle",
    "/api/rooms/{i}/check": "puzzle-check",
    "/api/admin/environments/{i}/close": "lab-force",
    "/api/events": "new-event",
    "/api/v1/bank": "bank",
    "/api/v1/bank/{eid}/transfer": "transfer",
    "/api/v1/reports/{eid}": "report",
    "/api/v1/reports/{eid}/export": "export",
    "/api/v1/files": "upload",
    "/api/v1/files/{f}": "download",
    "/api/audit": "audit",
    "/api/events/{eid}": "detail",
}


def record(c, r, status):
    path = getattr(r.scope.get("route"), "path", "/api/…")
    # Some FastAPI versions expose only the child router's template.
    if not path.startswith("/api/"):
        actual = r.scope["path"]
        prefix = next(
            (
                x
                for x in ("/api/events", "/api/v1", "/api")
                if actual == x or actual.startswith(x + "/")
            ),
            "/api",
        )
        path = prefix + path
    params = r.path_params
    op = ROUTES.get(path, "request")
    if r.scope["path"].startswith("/api/admin/models"):
        op = "ai-model"
    if path in ("/api/access/{op}", "/api/events/{eid}/{op}"):
        allowed = ACCESS if path.startswith("/api/access/") else EVENT
        if params.get("op") in allowed:
            op = params["op"]
            path = path.replace("{op}", op)
    if path == "/api/environments/{event}/{task}/{action}" and params.get("action") in (
        "start",
        "renew",
        "close",
    ):
        op = "lab-" + params["action"]
        path = path.replace("{action}", params["action"])
    if path.startswith("/api/security/"):
        op = "security"
    if hasattr(r.state, "operation"):
        op = r.state.operation
    eid = str(params.get("eid", ""))
    target = getattr(r.state, "audit_target", "")
    if eid.isascii() and eid.isdigit() and len(eid) <= 19:
        path = path.replace("{eid}", eid)
        target = target or "赛事 #" + eid
    if not hasattr(r.state, "audit_actor"):
        identity(c, r)
    c.execute(
        """insert into audit(actor,op,target,status,method,path,peer)
        values(?,?,?,?,?,?,?)""",
        (
            r.state.audit_actor,
            op,
            target,
            status,
            r.method[:12],
            path,
            r.client.host[:64] if r.client else None,
        ),
    )
    r.state.recorded = True


def persist(r, status):
    try:
        with db() as c:
            record(c, r, status)
    except sqlite3.Error:
        logging.getLogger(__name__).exception("审计写入失败 HTTP %s", status)


class AuditMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            return await self.app(scope, receive, send)
        request = Request(scope)
        started = False

        async def capture(message):
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                status = message["status"]
                if status >= 400 or (
                    request.method not in ("GET", "HEAD", "OPTIONS")
                    and not getattr(request.state, "recorded", False)
                ):
                    await run_in_threadpool(persist, request, status)
            await send(message)

        try:
            await self.app(scope, receive, capture)
        except Exception:
            if not started:
                await run_in_threadpool(persist, request, 500)
            raise


@router.get("/audit")
def logs(
    r: Request,
    response: Response,
    q: str = Query("", max_length=80),
    result: Literal["all", "denied", "failed", "success"] = "all",
    op: str = Query("", max_length=32),
    before: int = Query(0, ge=0, lt=2**63),
):
    with db() as c:
        _, perms = identity(c, r)
        require("查看审计" in perms)
        response.headers["Cache-Control"] = "private, no-store"
        clauses = [
            {
                "all": "1",
                "denied": "status in (401,403)",
                "failed": "status>=400 and status not in (401,403)",
                "success": "status between 200 and 299",
            }[result]
        ]
        args = []
        if before:
            clauses.append("rowid<?")
            args.append(before)
        if op:
            clauses.append("op=?")
            args.append(op)
        if q.strip():
            clauses.append(
                "(instr(actor,?) or instr(target,?) or instr(path,?) or instr(peer,?))"
            )
            args.extend([q.strip()] * 4)
        c.row_factory = sqlite3.Row
        rows = c.execute(
            """select rowid as id,actor,op,target,at,status,method,path,peer
            from audit where """
            + " and ".join(clauses)
            + " order by rowid desc limit 26",
            args,
        ).fetchall()
        return dict(items=[dict(x) for x in rows[:25]], more=len(rows) > 25)
