"""Aggregate only. Never return learner identifiers, submissions or answer keys."""
from datetime import date, timedelta
from fastapi import APIRouter, Request, Response, Query
from .database import db, identity, require, check
from .events import context

router = APIRouter()


@router.get("/teaching")
def teaching(r: Request, response: Response, days: int = 30,
             event: int = Query(0, ge=0, le=10**12)):
    response.headers["Cache-Control"] = "private, no-store"
    with db(readonly=True) as c:
        _, perms = identity(c, r)
        require("查看教学分析" in perms)
        check(days in (7, 30, 90), "请选择 7、30 或 90 天")
        today = date.fromisoformat(c.execute("select date('now','+8 hours')").fetchone()[0])
        start = (today - timedelta(days=days-1)).isoformat()
        unit = "人"
        if event:
            _, _, (_, _, phase, _, _), judge = context(c, r, event)
            require(judge and phase in ("已结束", "复现中"))
            if c.execute("select mode from rules where event=?", (event,)).fetchone()[0] == "team":
                unit = "队"
            source = """
                with tasks as (
                    select id,title,category from questions where event=:id and deleted=0
                ), attempts as (
                    select task,name as actor,points>0 as ok,date(at,'+8 hours') as day
                    from scores join tasks on tasks.id=scores.task
                    where event=:id and practice=0
                )"""
        else:
            source = """
                with tasks as (
                    select item as id, version, json_extract(body,'$.title') as title,
                        coalesce(nullif(json_extract(body,'$.category'),''),'综合') as category
                    from releases join editions using(item,version) where online=1
                ), attempts as (
                    select t.item as task,t.login as actor,t.correct as ok,
                           date(t.at,'unixepoch','+8 hours') as day
                    from trials t join tasks q on q.id=t.item and q.version=t.version
                    where t.at>=unixepoch(:start,'-8 hours') and t.at<=unixepoch()
                )"""
        params = dict(id=event, start=start)
        questions = [
            dict(id=i, title=title, category=cat, attempts=count, learners=learners, solved=solved)
            for i, title, cat, count, learners, solved in c.execute(source + """
                select id,title,category,count(actor),count(distinct actor),
                       count(distinct case when ok then actor end)
                from tasks left join attempts on task=id group by id order by id
            """, params)
        ]
        active, passed = c.execute(source + """
            select count(distinct actor),count(distinct case when ok then actor end) from attempts
        """, params).fetchone()
        daily = list(c.execute(source + """
            select day,count(*),count(distinct actor) from attempts group by day order by day
        """, params))
        return dict(unit=unit, active=active, passed=passed, questions=questions,
                    daily=daily, start=start if not event else None, today=today.isoformat())
