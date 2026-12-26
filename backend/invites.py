import hashlib, hmac, secrets, os, base64
from pathlib import Path
from .database import check


def options(c, eid):
    row = c.execute(
        "select ttl,tools from event_options where event=?", (eid,)
    ).fetchone() or (24, 1)
    return dict(inviteHours=row[0], tools=bool(row[1]))


def key():
    folder = Path(os.getenv("DB", "game.db")).parent / "storage"
    folder.mkdir(exist_ok=True)
    path = folder / ".invite-key"
    if not path.exists():
        with os.fdopen(
            os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb"
        ) as f:
            f.write(secrets.token_bytes(32))
    result = path.read_bytes()
    if len(result) != 32:
        raise RuntimeError("Invalid invitation key")
    return result


def code(secret, nonce):
    return base64.b32encode(hmac.digest(secret, nonce.encode(), "sha256")).decode()[:12]


def digest(raw):
    return hashlib.sha256(raw.upper().replace("-", "").encode()).hexdigest()


def revoke(c, eid, team):
    c.execute(
        "update invites set revoked=1 where event=? and team=? and used is null",
        (eid, team),
    )


def issue(c, eid, team, rule, now, initial=False):
    count = c.execute(
        "select count(*) from members where event=? and name=?", (eid, team)
    ).fetchone()[0]
    live = c.execute(
        "select count(*) from invites where event=? and team=? and used is null and revoked=0 and expires>?",
        (eid, team, now),
    ).fetchone()[0]
    slots = rule["maximum"] - count - live
    check(initial or slots > 0, "没有空余名额")
    if slots <= 0:
        return
    expiry = now + rule["inviteHours"] * 3600
    for end in (
        rule["until_at"],
        c.execute("select start from schedules where event=?", (eid,)).fetchone(),
    ):
        if isinstance(end, tuple):
            end = end[0]
        if end:
            expiry = min(expiry, end)
    check(expiry > now, "报名已结束")
    secret = key()
    for _ in range(slots):
        nonce = secrets.token_hex(16)
        c.execute(
            "insert into invites(event,team,nonce,digest,expires) values(?,?,?,?,?)",
            (eid, team, nonce, digest(code(secret, nonce)), expiry),
        )
    c.execute(
        "delete from invites where event=? and team=? and (revoked=1 or expires<=?) and used is null and id not in (select id from invites where event=? and team=? order by id desc limit 100)",
        (eid, team, now, eid, team),
    )


def listing(c, eid, team, now, editable):
    rows = c.execute(
        "select id,nonce,expires,used,revoked,digest from invites where event=? and team=? order by id desc",
        (eid, team),
    ).fetchall()
    secret = key() if rows and editable else None
    result = []
    for i, nonce, expires, used, revoked, expected in rows:
        state = (
            "已使用"
            if used
            else "已过期"
            if expires <= now
            else "已撤销"
            if revoked or not editable
            else "有效"
        )
        raw = code(secret, nonce) if state == "有效" else ""
        if raw and digest(raw) != expected:
            c.execute("update invites set revoked=1 where id=?", (i,))
            raw, state = "", "已撤销"
        result.append(
            dict(
                id=i,
                expires=expires,
                user=used,
                state=state,
                code="-".join(raw[j : j + 4] for j in range(0, len(raw), 4)),
            )
        )
    return result


def consume(c, eid, user, value, now):
    row = c.execute(
        "select id,team from invites where event=? and digest=? and used is null and revoked=0 and expires>?",
        (eid, digest(value), now),
    ).fetchone()
    check(row, "邀请码无效、已过期或已使用")
    i, team = row
    check(
        c.execute(
            "update invites set used=? where id=? and used is null and revoked=0 and expires>?",
            (user, i, now),
        ).rowcount,
        "邀请码已失效",
    )
    return team
