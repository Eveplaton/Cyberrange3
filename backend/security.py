import base64, hmac, os, secrets, time, ipaddress, hashlib
from pathlib import Path
from fastapi import APIRouter, Request, HTTPException, Response
from argon2.exceptions import VerifyMismatchError
from .database import db, identity, require, check, ph

router = APIRouter(prefix="/security")


def setting(c, key, default=""):
    row = c.execute("select value from security where key=?", (key,)).fetchone()
    return row[0] if row else default


def put(c, key, value):
    c.execute("insert or replace into security values(?,?)", (key, str(value)))


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def code(secret, n):
    mac = hmac.digest(base64.b32decode(secret), n.to_bytes(8, "big"), "sha1")
    i = mac[-1] & 15
    return f"{(int.from_bytes(mac[i : i + 4], 'big') & 0x7FFFFFFF) % 1000000:06d}"


def verify_otp(c, data, new=""):
    secret = new or setting(c, "otp")
    if not secret:
        return
    tick = int(time.time() // 30)
    for n in [tick, tick - 1, tick + 1]:
        if n > int(setting(c, "last", "0")) and hmac.compare_digest(
            code(secret, n).encode(), str(data.get("otp", "")).strip().encode()
        ):
            put(c, "last", n)
            return
    raise HTTPException(400, "请输入有效且未使用的动态码")


def guard(c, r, op, name, data):
    if op == "login":
        n = c.execute(
            "select count(*) from audit where op='login' and target=? and status=400 and at>=datetime('now','-5 minutes')",
            (name,),
        ).fetchone()[0]
        if n >= 6:
            raise HTTPException(429, "尝试次数过多，请在五分钟后重试")
        check(
            2 <= len(name) <= 24 and len(str(data.get("password", ""))) <= 128,
            "账号或密码错误",
        )
    if op == "register":
        mode = setting(c, "mode", "open")
        check(mode != "closed", "暂未开放注册")
        if mode == "invite":
            check(
                hmac.compare_digest(
                    setting(c, "invite"), digest(str(data.get("invite", "")).strip())
                ),
                "邀请码无效",
            )
        if os.getenv("CR_CAPTCHA") == "1":
            key = str(data.get("challenge", ""))
            row = c.execute(
                "select answer from challenges where id=? and expires>unixepoch()",
                (key,),
            ).fetchone()
            c.execute("delete from challenges where id=?", (key,))
            if not row or row[0] != str(data.get("answer", "")).strip():
                c.commit()
                raise HTTPException(400, "验证失败，请刷新算式")


@router.get("/challenge")
def challenge(response: Response):
    response.headers["Cache-Control"] = "no-store"
    with db() as c:
        result = dict(mode=setting(c, "mode", "open"))
        if os.getenv("CR_CAPTCHA") == "1" and result["mode"] != "closed":
            a, b = secrets.randbelow(80) + 10, secrets.randbelow(30) + 1
            key = secrets.token_urlsafe(20)
            c.execute("delete from challenges where expires<=unixepoch()")
            c.execute(
                "insert into challenges values(?,?,unixepoch()+180)", (key, str(a + b))
            )
            result.update(id=key, text=f"{a} + {b}")
        return result


@router.get("/overview")
def overview(r: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with db() as c:
        require(identity(c, r)[0] == "admin")
        marker = Path("/run/cr-status/verified-backup")
        return dict(
            mode=setting(c, "mode", "open"),
            otp=bool(setting(c, "otp")),
            backup=int(marker.stat().st_mtime) if marker.exists() else 0,
            sessions=c.execute(
                "select login,count(*),max(expires) from sessions where expires>unixepoch() group by login order by 3 desc"
            ).fetchall(),
            blocked=c.execute(
                "select ip from denied where until>unixepoch()"
            ).fetchall(),
            active=c.execute(
                "select count(*) from labs where status='running'"
            ).fetchone()[0],
            alerts=c.execute(
                """select peer,count(*),max(at) from audit where at>=datetime('now','-24 hours') and (status in (403,429) or (op='login' and status=400)) group by peer order by 2 desc"""
            ).fetchall(),
            peer=r.client.host,
        )


@router.post("/{action}")
def manage(action: str, data: dict, r: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with db() as c:
        user, _ = identity(c, r)
        require(user and (user == "admin" or action == "password"))
        value = str(data.get("value", ""))
        if action != "password":
            value = value.strip()
        r.state.audit_target = action[:24]
        if action in ("password", "setup", "enable", "disable"):
            n = c.execute(
                "select count(*) from audit where actor=? and op='security' and status=400 and at>=datetime('now','-5 minutes')",
                (user,),
            ).fetchone()[0]
            if n >= 6:
                raise HTTPException(429, "请稍后再试")
            try:
                ph.verify(
                    c.execute(
                        "select password from users where login=?", (user,)
                    ).fetchone()[0],
                    str(data.get("password", "")),
                )
            except VerifyMismatchError:
                raise HTTPException(400, "当前密码错误")
            if action == "password":
                if user == "admin":
                    verify_otp(c, data)
                check(
                    10 <= len(value) <= 128 and value != data["password"],
                    "新密码需为 10–128 位且不能与原密码相同",
                )
                c.execute(
                    "update users set password=? where login=?", (ph.hash(value), user)
                )
                c.execute("delete from sessions where login=?", (user,))
                response.delete_cookie("sid")
            elif action == "disable":
                check(setting(c, "otp"), "尚未绑定")
                verify_otp(c, data)
                put(c, "otp", "")
                put(c, "last", 0)
            else:
                check(not setting(c, "otp"), "已绑定")
                if action == "setup":
                    key = base64.b32encode(secrets.token_bytes(20)).decode()
                    put(c, "pending", key)
                    put(c, "deadline", int(time.time()) + 300)
                    put(c, "owner", digest(r.cookies["sid"]))
                    return key
                check(
                    setting(c, "pending")
                    and int(setting(c, "deadline")) > time.time()
                    and setting(c, "owner") == digest(r.cookies["sid"]),
                    "请重新生成密钥",
                )
                verify_otp(c, data, setting(c, "pending"))
                put(c, "otp", setting(c, "pending"))
                put(c, "pending", "")
                c.execute(
                    "delete from sessions where login='admin' and token<>?",
                    (r.cookies["sid"],),
                )
        elif action == "mode":
            check(value in ("open", "invite", "closed"), "策略无效")
            put(c, "mode", value)
            r.state.audit_target = "mode " + value
            if value == "invite":
                key = secrets.token_urlsafe(12)
                put(c, "invite", digest(key))
                return key
        elif action == "revoke":
            c.execute(
                "delete from sessions where login=? and token<>?",
                (value, r.cookies["sid"]),
            )
            r.state.audit_target = "revoke " + value[:24]
        elif action in ("block", "allow"):
            try:
                ip = ipaddress.ip_address(value)
            except ValueError:
                raise HTTPException(400, "地址无效")
            require(str(ip) != r.client.host and not ip.is_loopback)
            r.state.audit_target = action + " " + str(ip)
            if action == "block":
                c.execute(
                    "insert or replace into denied values(?,unixepoch()+3600)",
                    (str(ip),),
                )
            else:
                c.execute("delete from denied where ip=?", (str(ip),))
        else:
            raise HTTPException(404, "操作无效")
        return ""
