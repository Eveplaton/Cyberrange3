import os, sqlite3
from contextlib import contextmanager
from fastapi import HTTPException
from argon2 import PasswordHasher

ph = PasswordHasher()
permissions = ["账号管理", "角色授权", "创建赛事"]


@contextmanager
def db():
    c = sqlite3.connect(os.getenv("DB", "game.db"))
    try:
        with c:
            c.execute("begin immediate")
            yield c
    finally:
        c.close()


with db() as c:
    c.executescript("""

    begin immediate;
    create table if not exists schedules(event integer primary key, start integer, freeze integer, finish integer);
    create table if not exists notices(id integer primary key,event integer,body text,at text default current_timestamp);
    create table if not exists events(id integer primary key, title text unique, description text, phase text, cutoff integer, owner text);
    create table if not exists squads(event integer,name text,token text unique,primary key(event,name));
    create table if not exists members(event integer,login text,name text,primary key(event,login));
    create table if not exists scores(id integer primary key,event integer,name text,task integer,points integer,practice integer,at text default current_timestamp);
    create unique index if not exists event_once on scores(event,name,task,practice) where points>0;
    create table if not exists users(login text primary key, password text, active integer default 1, team text);
    create table if not exists sessions(token text primary key, login text, expires integer);
    create table if not exists grants(role text, perm text, primary key(role,perm));
    create table if not exists roles(login text, role text, primary key(login,role));
    create table if not exists audit(actor text, op text, target text, at text default current_timestamp);
    """)

    if not c.execute("select 1 from events").fetchone():
        c.execute(
            "insert into events values(1,'校园网络安全挑战赛','','报名中',null,'admin')"
        )
        if c.execute(
            "select 1 from sqlite_master where type='table' and name='game'"
        ).fetchone():
            c.execute(
                "update events set (phase,cutoff)=(select phase,cutoff from game where id=1)"
            )
            c.execute("insert into squads select 1,name,token from teams")
            c.execute(
                "insert into members select 1,login,team from users where team is not null"
            )
            c.execute(
                "insert into scores select id,1,name,task,points,practice,at from attempts"
            )
            c.execute(
                "update grants set perm='event:1' where perm='管理赛事 · 校园网络安全挑战赛'"
            )
    if not c.execute("select 1 from users where login='admin'").fetchone():
        password = os.environ["ADMIN_PASSWORD"]
        if len(password) < 10:
            raise RuntimeError("ADMIN_PASSWORD 至少 10 位")
        c.execute(
            "insert into users(login,password) values('admin',?)", (ph.hash(password),)
        )
        for role, perm in zip(
            ["账号管理员", "授权管理员", "校赛裁判"], permissions[:2] + ["event:1"]
        ):
            c.execute("insert into grants values(?,?)", (role, perm))
            c.execute("insert into roles values('admin',?)", (role,))

    # Seed only events that existed before per-event questions were introduced.
    if not c.execute(
        "select 1 from sqlite_master where type='table' and name='questions'"
    ).fetchone():
        from .tasks import tasks

        c.execute("""create table questions(
            event integer, id integer, category text, title text, points integer,
            prompt text, sample text, answer text, deleted integer default 0,
            primary key(event,id))""")
        for (eid,) in c.execute("select id from events").fetchall():
            c.executemany(
                "insert into questions values(?,?,?,?,?,?,?,?,0)",
                [(eid, i, *row) for i, row in enumerate(tasks)],
            )


def labels(c):
    result = {p: p for p in permissions}
    for i, title in c.execute("select id,title from events"):
        result[f"event:{i}"] = f"管理赛事 · {title}"
    return result


def identity(c, r):
    row = c.execute(
        """select u.login from sessions s join users u using(login)
        where s.token=? and s.expires>unixepoch() and u.active=1""",
        (r.cookies.get("sid"),),
    ).fetchone()
    user = row[0] if row else None
    perms = {
        x[0]
        for x in c.execute(
            "select perm from roles join grants using(role) where login=?", (user,)
        )
    }
    return user, set(labels(c)) if user == "admin" else perms


def require(ok):
    if not ok:
        raise HTTPException(403, "无操作权限，请检查登录状态或联系管理员")


def check(ok, msg):
    if not ok:
        raise HTTPException(400, msg)
