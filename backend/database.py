import os, sqlite3
from contextlib import contextmanager, nullcontext
from threading import Lock
from fastapi import HTTPException
from argon2 import PasswordHasher

ph = PasswordHasher()
permissions = [
    "账号管理",
    "角色授权",
    "创建赛事",
    "公共题库",
    "查看审计",
    "发布练习",
    "管理环境",
    "查看资源监控",
    "批量导入",
    "删除题目",
    "删除赛事",
    "管理回收站",
    "管理镜像",
    "查看拓扑",
    "查看教学分析",
]


# SQLite has a single writer. Queue local writers before BEGIN IMMEDIATE
# instead of making every request thread race through SQLite's busy retries.
# The DB transaction still coordinates separate processes (API / worker).
_writer = Lock()


@contextmanager
def db(*, readonly=False):
    with nullcontext() if readonly else _writer:
        c = sqlite3.connect(os.getenv("DB", "game.db"))
        try:
            with c:
                if readonly:
                    c.execute("pragma query_only=on")
                    c.execute("begin")
                else:
                    c.execute("begin immediate")
                yield c
        finally:
            c.close()


with db() as c:
    c.executescript("""

    begin immediate;
    create table if not exists ai_models(
        id integer primary key autoincrement, name text unique not null,
        kind text not null, model text not null, base text not null,
        secret text not null, revision text unique not null,
        tested int, healthy int, latency int);
    create table if not exists ai_default(
        id integer primary key check(id=1), selected integer not null);
    create table if not exists wagner_chats(
        id text primary key, owner text not null, item integer, version integer,
        updated integer not null, messages text not null);
    create index if not exists wagner_owner on wagner_chats(owner,updated);
    create table if not exists wagner_usage(day int, owner text, calls int, primary key(day,owner));
    create table if not exists event_stops(event integer primary key, kind text, at integer, reason text);
    create table if not exists lab_policy(id integer primary key check(id=1), reserve integer not null);
    create table if not exists trash(id integer primary key autoincrement,kind text,ref integer,title text,previous text,actor text,at int default(unixepoch()),unique(kind,ref));
    create table if not exists batches(token text primary key,actor text,hash text,expires int);
    create table if not exists bindings(kind text primary key,tag text);
    create table if not exists inventory(tag text primary key,digest text,size int,compatible text,seen int);
    create table if not exists operations(id integer primary key autoincrement,actor text,action text,tag text,kind text,digest text,state text default 'pending',at int default(unixepoch()));
    create table if not exists telemetry(minute int primary key,cpu real,memory real,disk real,active int);
    create table if not exists snapshots(id integer primary key,at int,data text);
    create table if not exists launches(id integer primary key,tag text,digest text);
    create table if not exists security(key text primary key,value text);
    create table if not exists challenges(id text primary key,answer text,expires integer);
    create table if not exists denied(ip text primary key,until integer);

    create table if not exists event_options(event integer primary key,ttl integer,tools integer);
    create table if not exists invites(id integer primary key autoincrement,event integer,team text,nonce text,digest text unique,expires integer,used text,revoked integer default 0);
    create index if not exists team_codes on invites(event,team);
    create table if not exists rules(event integer primary key,mode text,minimum int,maximum int,capacity int,manual int,late int,until_at int,hours int,ended int,legacy int);
    create table if not exists entries(event int,name text,captain text,status text,note text default '', primary key(event,name));
    create table if not exists decisions(event int,name text,actor text,status text,note text,at int default(unixepoch()));
    create table if not exists bank(id integer primary key,creator text,state text,version int);
    create table if not exists editions(item int,version int,body text,at int default(unixepoch()),primary key(item,version));
    create table if not exists origins(event int,task int,item int,version int,primary key(event,task));
    create table if not exists asset_alias(id text primary key,source text);
    create table if not exists assets(id text primary key,filename text,size int,owner text,kind text,at int default(unixepoch()));
    create table if not exists materials(event int,task int,files text,primary key(event,task));
    create table if not exists papers(id integer primary key,event int,name text,task int,actor text,body text,pdf text,status text,note text,until_at int,at int default(unixepoch()));
    create index if not exists paper_history on papers(event,name,task,id);
    create table if not exists staff(event int,login text,primary key(event,login));
    create table if not exists schedules(event integer primary key, start integer, freeze integer, finish integer);
    create table if not exists notices(id integer primary key,event integer,body text,at text default current_timestamp);
    create table if not exists events(id integer primary key, title text unique, description text, phase text, cutoff integer, owner text);
    create table if not exists squads(event integer,name text,token text unique,primary key(event,name));
    create table if not exists members(event integer,login text,name text,primary key(event,login));
    create table if not exists scores(id integer primary key,event integer,name text,task integer,points integer,practice integer,at text default current_timestamp);
    create unique index if not exists event_once on scores(event,name,task,practice) where points>0;
    create index if not exists score_history on scores(event,name,id);
    create index if not exists official_scores on scores(event,id) where practice=0 and points>0;
    create index if not exists notices_event on notices(event,id);
    create table if not exists users(login text primary key, password text, active integer default 1, team text);
    create table if not exists sessions(token text primary key, login text, expires integer);
    create table if not exists grants(role text, perm text, primary key(role,perm));
    create table if not exists roles(login text, role text, primary key(login,role));
    create table if not exists releases(item integer primary key,version int,online int,at int);
    create table if not exists saved_sources(item integer primary key,event int,task int);
    create table if not exists favorites(login text,item int,primary key(login,item));
    create table if not exists trials(id integer primary key,login text,item int,version int,correct int,at int default(unixepoch()));
    create index if not exists personal_activity on trials(login,at);
    create index if not exists training_progress on trials(item,version,login,correct);
    create table if not exists lab_tasks(event int,task int,kind text,primary key(event,task));
    create table if not exists labs(id integer primary key autoincrement,event int,task int,version int,owner text,mode text,kind text,status text,created int default(unixepoch()),expires int,renewals int default 0,material text,digest text,memory text,cpu text);
    create index if not exists labs_active on labs(status,mode,id);
    create unique index if not exists lab_owner on labs(event,owner) where status in ('queued','starting','running','closing');
    create table if not exists images(tag text primary key,enabled int default 1,present int default 0,image_id text);
    create table if not exists workers(name text primary key,capacity integer,seen integer,ready integer,drain integer default 0);
    create table if not exists placements(id integer primary key,node text not null);
    create table if not exists runtime(pool text primary key,seen int default 0,ready int default 0);
    insert into runtime(pool) select lower(hex(randomblob(16))) where not exists(select 1 from runtime);
    create table if not exists audit(actor text, op text, target text, at text default current_timestamp);
    """)

    from .images import IMAGES

    c.executemany(
        "insert or ignore into images(tag) values(?)",
        [(tag,) for tag in set(IMAGES.values())],
    )
    c.execute("create index if not exists audit_attempt on audit(op,target,at)")
    c.execute("create index if not exists audit_date on audit(at)")
    audit_columns = {row[1] for row in c.execute("pragma table_info(audit)")}
    for column in ("status integer", "method text", "path text", "peer text"):
        if column.split()[0] not in audit_columns:
            c.execute("alter table audit add column " + column)
    c.execute("create index if not exists audit_status on audit(status)")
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

    c.execute("""insert or ignore into rules
        select id,'team',1,50,50,0,1,null,24,
        case when phase in ('已结束','复现中') then unixepoch() end,1 from events""")
    c.execute("""insert or ignore into entries(event,name,captain,status)
        select event,name,(select login from members m where m.event=s.event and m.name=s.name order by rowid limit 1),'已通过' from squads s""")


def labels(c):
    result = {p: p for p in permissions}
    for i, title in c.execute(
        "select id,title from events where id not in (select ref from trash where kind='event')"
    ):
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
    r.state.audit_actor = user
    return user, set(labels(c)) if user == "admin" else perms


def require(ok):
    if not ok:
        raise HTTPException(403, "无操作权限，请检查登录状态或联系管理员")


def check(ok, msg):
    if not ok:
        raise HTTPException(400, msg)
