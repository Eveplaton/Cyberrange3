import os, secrets, sqlite3, re
from contextlib import contextmanager
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles

app = FastAPI(docs_url=None, redoc_url=None)
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
ph=PasswordHasher()
permissions=["账号管理","角色授权","管理赛事 · 校园网络安全挑战赛"]

tasks = [
    ("日志分析","午夜的告警",100,"监控记录中，哪一分钟首次出现服务异常？按 HH:MM 提交。","00:11  API  200\n00:12  API  503\n00:13  API  200","00:12"),
    ("数据分析","丢失的样本",150,"每分钟采样一次，统计下列时间段内缺失的样本数。提交整数。","09:00  09:01  09:04  09:05  09:07","3"),
    ("运维","恢复窗口",200,"从告警到恢复共经过多少秒？仅提交整数。","16:58:43  ALERT\n17:00:12  RESTORED","89"),
    ("审计","变更追踪",250,"找出没有对应审批记录的变更单，提交完整编号。","审批  CR-17  CR-21  CR-24\n执行  CR-21  CR-22  CR-24","CR-22"),
    ("监控","响应分位数",300,"按最近秩法计算 P90。取升序排列第 ceil(0.9 × n) 项，提交毫秒数。","12  90  25  17  21  27  15  19  28  31","31"),
    ("容量规划","存储余量",350,"总容量 80 GiB，已用 36 GiB，须保留总容量的 20%。每天新增 4 GiB，最多再存多少整天？","80 GiB   /   36 GiB   /   4 GiB per day","7")
]

@contextmanager
def db():
    c = sqlite3.connect(os.getenv("DB","game.db"))
    try:
        with c:
            c.execute("begin immediate")
            yield c
    finally:
        c.close()

with db() as c:
    c.executescript("""
    create table if not exists teams(name text primary key, token text unique);
    create table if not exists game(id integer primary key, phase text, cutoff integer);
    insert or ignore into game values(1,'报名中',null);
    create table if not exists attempts(id integer primary key, name text, task integer, points integer, practice integer, at text default current_timestamp);
    create unique index if not exists once_only on attempts(name,task,practice) where points>0;
    create table if not exists users(login text primary key, password text, active integer default 1, team text);
    create table if not exists sessions(token text primary key, login text, expires integer);
    create table if not exists grants(role text, perm text, primary key(role,perm));
    create table if not exists roles(login text, role text, primary key(login,role));
    create table if not exists audit(actor text, op text, target text, at text default current_timestamp);
    """)
    if not c.execute("select 1 from users where login='admin'").fetchone():
        password=os.environ['ADMIN_PASSWORD']
        if len(password)<10:
            raise RuntimeError("ADMIN_PASSWORD 至少 10 位")
        c.execute("insert into users(login,password) values('admin',?)",(ph.hash(password),))
        for role,perm in zip(["账号管理员","授权管理员","校赛裁判"],permissions):
            c.execute("insert into grants values(?,?)",(role,perm))
            c.execute("insert into roles values('admin',?)",(role,))

def identity(c,r):
    row=c.execute("""select u.login,u.team from sessions s join users u using(login)
        where s.token=? and s.expires>unixepoch() and u.active=1""",(r.cookies.get('sid'),)).fetchone()
    user,team=row or (None,None)
    perms={x[0] for x in c.execute("select perm from roles join grants using(role) where login=?",(user,))}
    return user,team,perms

def require(ok):
    if not ok:
        raise HTTPException(403,"无操作权限，请检查登录状态或联系管理员")

def account(c,r,response,data,user,perms):
    op=data['op']
    name=str(data.get('name','')).strip()
    pw=str(data.get('password',''))
    sid=r.cookies.get('sid')
    if op=='logout':
        c.execute("delete from sessions where token=?",(sid,))
        response.delete_cookie('sid')
        return "已退出"
    if op=='login':
        row=c.execute("select password,active from users where login=?",(name,)).fetchone()
        try:
            check(row and ph.verify(row[0],pw),"账号或密码错误")
        except VerifyMismatchError:
            raise HTTPException(400,"账号或密码错误")
        check(row[1],"账号已停用")
        token=secrets.token_urlsafe(32)
        c.execute("delete from sessions where token=? or expires<=unixepoch()",(sid,))
        c.execute("insert into sessions values(?,?,unixepoch()+43200)",(token,name))
        response.set_cookie('sid',token,httponly=True,samesite='strict',secure=r.url.scheme=='https',max_age=43200)
        return "登录成功"
    if op in ('register','add'):
        require(op=='register' or permissions[0] in perms)
        check(re.fullmatch(r"[\w-]{2,24}",name),"账号需要 2–24 位文字、数字、下划线或短横线")
        check(10<=len(pw)<=128,"密码长度须为 10–128 位")
        check(not c.execute("select 1 from users where login=?",(name,)).fetchone(),"账号已存在")
        c.execute("insert into users(login,password) values(?,?)",(name,ph.hash(pw)))
    elif op=='toggle':
        require(permissions[0] in perms and name not in ('admin',user))
        check(c.execute("update users set active=1-active where login=?",(name,)).rowcount,"账号不存在")
        c.execute("delete from sessions where login=?",(name,))
    elif op in ('assign','role'):
        require(permissions[1] in perms)
        items=data.get('items',[])
        check(isinstance(items,list) and all(isinstance(i,str) for i in items),"请选择有效权限或角色")
        if op=='role':
            check(1<=len(name)<=24 and items and set(items)<=set(permissions),"请填写角色并勾选权限")
            check(not c.execute("select 1 from grants where role=?",(name,)).fetchone(),"角色已存在")
            c.executemany("insert into grants values(?,?)",[(name,i) for i in set(items)])
        else:
            require(name!='admin' and c.execute("select 1 from users where login=?",(name,)).fetchone())
            check(set(items)<={x[0] for x in c.execute("select role from grants")},"角色不存在")
            c.execute("delete from roles where login=?",(name,))
            c.executemany("insert into roles values(?,?)",[(name,i) for i in set(items)])
    else:
        raise HTTPException(400,"未知操作")
    c.execute("insert into audit(actor,op,target) values(?,?,?)",(user,op,name))
    return "已保存"

def check(ok,msg):
    if not ok:
        raise HTTPException(400,msg)

@app.get("/api")
def state(r:Request):
    with db() as c:
        user,me,perms=identity(c,r)
        users=c.execute("select login,active from users order by login").fetchall() if perms.intersection(permissions[:2]) else []
        roles=c.execute("select role,perm from grants").fetchall() if permissions[1] in perms else []
        assigned=c.execute("select login,role from roles").fetchall() if roles else []
        phase,cut=c.execute("select phase,cutoff from game").fetchone()
        ranks=c.execute("""select t.name, coalesce(sum(a.points),0) score from teams t
            left join attempts a on a.name=t.name and a.practice=0 and a.points>0 and (? is null or a.id<=?)
            group by t.name order by score desc,max(a.id),t.name""",(cut,cut)).fetchall()
        done=[x[0] for x in c.execute("select distinct task from attempts where name=? and points>0",(me,))]
        history=c.execute("select task,points,practice,at from attempts where name=? order by id desc limit 50",(me,)).fetchall()
        return dict(user=user,users=users,roles=roles,assigned=assigned,rights=[p in perms for p in permissions],labels=permissions,
            me=me,phase=phase,ranks=ranks,done=done,history=history,
            tasks=[t[:5] if me and phase!='报名中' else t[:3] for t in tasks])

@app.post("/api")
def action(data:dict,r:Request,response:Response):
    op=data.get("op")
    value=str(data.get("value","")).strip()
    with db() as c:
        user,me,perms=identity(c,r)
        if op not in ('create','join','phase','submit'):
            return account(c,r,response,data,user,perms)
        require(user)
        phase=c.execute("select phase from game").fetchone()[0]
        if op in ("create","join"):
            check(not me,"已有队伍")
            token=value
            if op=="create":
                check(phase in ("报名中","比赛中"),"报名已截止")
                check(re.fullmatch(r"[\w\-\u4e00-\u9fff]{2,16}",value),"队名需为 2 至 16 位文字、数字、下划线或短横线")
                check(not c.execute("select 1 from teams where name=?",(value,)).fetchone(),"队名已使用")
                token=secrets.token_urlsafe(20)
                c.execute("insert into teams values(?,?)",(value,token))
            check(c.execute("select 1 from teams where token=?",(token,)).fetchone(),"无效队伍码")
            c.execute("update users set team=(select name from teams where token=?) where login=?",(token,user))
            return "请保存队伍码，凭此码邀请队友："+token
        if op=="submit":

            check(me and phase in ("比赛中","封榜中","复现中"),"当前无法答题")
            i=data.get("task")
            check(type(i)==int and 0<=i<len(tasks) and value,"请检查题目和答案")
            check(not c.execute("select 1 from attempts where name=? and task=? and points>0",(me,i)).fetchone(),"本队已完成")
            score=tasks[i][2] if value==tasks[i][-1] else 0
            c.execute("insert into attempts(name,task,points,practice) values(?,?,?,?)",(me,i,score,int(phase=="复现中")))
            return ("练习完成，不计分" if phase=="复现中" else f"回答正确 +{score}") if score else "答案有误，请重试"
        require(permissions[2] in perms)
        allowed={"报名中":["比赛中"],"比赛中":["封榜中","已结束"],"封榜中":["已结束"],"已结束":["复现中"],"复现中":[]}
        check(value in allowed[phase],"无效状态变更")
        cutoff=c.execute("select coalesce(max(id),0) from attempts").fetchone()[0] if value=="封榜中" else None
        c.execute("update game set phase=?,cutoff=?",(value,cutoff))
        return "赛事状态已更新"

app.mount("/", StaticFiles(directory="dist",html=True))
