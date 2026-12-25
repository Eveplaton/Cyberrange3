from .database import check


def questions(c, eid, visible):
    rows = c.execute(
        """select category,title,points,prompt,sample,id from questions
        where event=? and deleted=0 order by id""",
        (eid,),
    )
    return [row if visible else (*row[:3], "", "", row[5]) for row in rows]


def manage(c, eid, op, data, user):
    tid = data.get("task")
    previous = ""
    if op != "add-question":
        check(type(tid) is int and 0 <= tid < 2**63, "题号无效")
        row = c.execute(
            "select answer from questions where event=? and id=? and deleted=0",
            (eid, tid),
        ).fetchone()
        check(row, "题目不存在")
        previous = row[0]
    if op == "delete-question":
        c.execute(
            "update questions set deleted=1,answer='' where event=? and id=?",
            (eid, tid),
        )
    else:

        def field(key, limit, optional=False):
            text = data.get(key, "")
            check(
                isinstance(text, str)
                and len(text.strip()) <= limit
                and (optional or text.strip()),
                "请检查题目内容和长度",
            )
            return text.strip()

        category = field("category", 32)
        title = field("title", 100)
        prompt = field("prompt", 5000)
        sample = field("sample", 5000, True)
        answer = field("answer", 512, op == "edit-question")
        points = str(data.get("points", ""))
        check(
            points.isdecimal() and len(points) <= 5 and 1 <= int(points) <= 10000,
            "分值须为 1 至 10000 的整数",
        )
        if op == "add-question":
            tid = c.execute(
                "select coalesce(max(id),-1)+1 from questions where event=?", (eid,)
            ).fetchone()[0]
        check(
            not c.execute(
                "select 1 from questions where event=? and title=? and deleted=0 and id<>?",
                (eid, title, tid),
            ).fetchone(),
            "本场已有同名题目",
        )
        values = (
            category,
            title,
            int(points),
            prompt,
            sample,
            answer or previous,
            eid,
            tid,
        )
        if op == "add-question":
            c.execute(
                "insert into questions(category,title,points,prompt,sample,answer,event,id) values(?,?,?,?,?,?,?,?)",
                values,
            )
        else:
            c.execute(
                "update questions set category=?,title=?,points=?,prompt=?,sample=?,answer=? where event=? and id=?",
                values,
            )
    c.execute(
        "insert into audit(actor,op,target) values(?,?,?)", (user, op, f"{eid}:{tid}")
    )
    return "题目已删除" if op == "delete-question" else "题目已保存"
