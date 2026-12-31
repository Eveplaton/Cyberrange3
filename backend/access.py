import re, secrets, os
from .security import guard, verify_otp
from fastapi import APIRouter, Request, Response, HTTPException
from argon2.exceptions import VerifyMismatchError
from .audit import record
from .database import db, identity, require, check, ph, permissions, labels

router = APIRouter()


@router.get("/access")
def access(r: Request):
    with db(readonly=True) as c:
        user, perms = identity(c, r)
        users = (
            c.execute("select login,active from users order by login").fetchall()
            if perms.intersection(permissions[:2])
            else []
        )
        roles = (
            c.execute("select role,perm from grants order by role").fetchall()
            if permissions[1] in perms
            else []
        )
        assigned = c.execute("select login,role from roles").fetchall() if roles else []
        return dict(
            user=user,
            users=users,
            roles=roles,
            assigned=assigned,
            rights=[p in perms for p in permissions],
            labels=labels(c) if permissions[1] in perms else {},
        )


@router.post("/access/{op}")
def change(op: str, data: dict, r: Request, response: Response):
    with db() as c:
        user, perms = identity(c, r)
        name = str(data.get("name", "")).strip()
        if op != "logout" and (
            re.fullmatch(r"[\w-]{2,24}", name)
            or (op == "role" and name.isprintable() and len(name) <= 24)
        ):
            r.state.audit_target = name
        guard(c, r, op, name, data)
        result = account(c, r, response, {**data, "op": op}, user, perms)
        if op == "login":
            r.state.audit_actor = name
        record(c, r, 200)
        return result


def account(c, r, response, data, user, perms):
    op = data["op"]
    name = str(data.get("name", "")).strip()
    pw = str(data.get("password", ""))
    sid = r.cookies.get("sid")
    if op == "logout":
        c.execute("delete from sessions where token=?", (sid,))
        response.delete_cookie("sid")
        return "已退出"
    if op == "login":
        row = c.execute(
            "select password,active from users where login=?", (name,)
        ).fetchone()
        try:
            check(row and ph.verify(row[0], pw), "账号或密码错误")
        except VerifyMismatchError:
            raise HTTPException(400, "账号或密码错误")
        check(row[1], "账号已停用")
        if name == "admin":
            verify_otp(c, data)
        token = secrets.token_urlsafe(32)
        c.execute("delete from sessions where token=? or expires<=unixepoch()", (sid,))
        c.execute("insert into sessions values(?,?,unixepoch()+43200)", (token, name))
        response.set_cookie(
            "sid",
            token,
            httponly=True,
            samesite="strict",
            secure=r.url.scheme == "https" or os.getenv("CR_HTTPS") == "1",
            max_age=43200,
        )
        return "登录成功"
    if op in ("register", "add"):
        require(op == "register" or permissions[0] in perms)
        check(
            re.fullmatch(r"[\w-]{2,24}", name),
            "账号需要 2–24 位文字、数字、下划线或短横线",
        )
        check(10 <= len(pw) <= 128, "密码长度须为 10–128 位")
        check(
            not c.execute("select 1 from users where login=?", (name,)).fetchone(),
            "账号已存在",
        )
        c.execute("insert into users(login,password) values(?,?)", (name, ph.hash(pw)))
    elif op == "toggle":
        require(permissions[0] in perms and name not in ("admin", user))
        check(
            c.execute(
                "update users set active=1-active where login=?", (name,)
            ).rowcount,
            "账号不存在",
        )
        c.execute("delete from sessions where login=?", (name,))
    elif op in ("assign", "role"):
        require(permissions[1] in perms)
        items = data.get("items", [])
        check(
            isinstance(items, list) and all(isinstance(i, str) for i in items),
            "请选择有效权限或角色",
        )
        if op == "role":
            check(
                1 <= len(name) <= 24 and items and set(items) <= set(labels(c)),
                "请填写角色并勾选权限",
            )
            check(
                not c.execute("select 1 from grants where role=?", (name,)).fetchone(),
                "角色已存在",
            )
            c.executemany(
                "insert into grants values(?,?)", [(name, i) for i in set(items)]
            )
        else:
            require(
                name != "admin"
                and c.execute("select 1 from users where login=?", (name,)).fetchone()
            )
            check(
                set(items) <= {x[0] for x in c.execute("select role from grants")},
                "角色不存在",
            )
            c.execute("delete from roles where login=?", (name,))
            c.executemany(
                "insert into roles values(?,?)", [(name, i) for i in set(items)]
            )
    else:
        raise HTTPException(400, "未知操作")
    return "已保存"
