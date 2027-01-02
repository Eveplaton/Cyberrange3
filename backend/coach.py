"""Practice-only coaching. No question text, answers or identity reach the model."""
import os
import threading
from functools import lru_cache
import httpx
from fastapi import APIRouter, Request, Response
from .database import check, identity, require
from .schedule import snapshot
from .training import release

router = APIRouter()
slot = threading.BoundedSemaphore(1)
LEVELS = ("入门", "简单", "中等", "困难")
GUIDES = {
    "logs": ("日志分类", "先辨认时间、来源和状态字段。", "按目标状态逐行标记，区分来源编号与事件数。", "把记录分成几组分别计数，再用总记录数交叉核对。"),
    "config": ("配置核对", "把题面要求列成一份检查清单。", "逐项比较实际值和规定值，留意单位与默认值。", "反向检查符合要求的项，确认每一项只计入一次。"),
    "timeline": ("时间线整理", "把时间和事件标识分成两列。", "统一时间格式后再排序，注意日期边界。", "检查相邻记录，标明同一时间发生的不同事件。"),
    "general": ("信息整理", "先用自己的话复述要提交的结果。", "把已知条件和待求量分开，尝试一个最小样例。", "逐条核对推理依据，再检查结果格式、单位和大小写。"),
}


def recommend(tasks):
    """Rank current releases by recent unfinished work, saves and matched difficulty."""
    levels = {v: k for k, v in enumerate(LEVELS)}
    mastered = {}
    for q in tasks:
        if q["passed"]:
            cat = q["category"]
            mastered[cat] = max(mastered.get(cat, -1), levels.get(q["difficulty"], 0))
    choices = []
    for q in tasks:
        if q["passed"]:
            continue
        target = min(3, mastered.get(q["category"], -1) + 1)
        delta = levels.get(q["difficulty"], 1) - target
        if q["last"]:
            rank, reason = 0, "上次尝试还未通过"
        elif q["saved"]:
            rank, reason = 1, "收藏中尚未完成"
        elif delta == 0 and target:
            rank, reason = 2, "按本方向已完成的难度进阶"
        else:
            rank, reason = 3, "补齐本方向基础" if delta <= 0 else "拓展新的练习"
        choices.append(((rank, -(q["last"] or 0), abs(delta), q["id"]),
                        dict(id=q["id"], reason=reason)))
    return [item for _, item in sorted(choices)[:3]]


@lru_cache(maxsize=128)
def infer(model, topic, difficulty, stage, hint):
    # Fixed loopback origin. Only trusted constants and coarse learning stages.
    prompt = (f"你是学习教练。学生正在做{difficulty}级的{topic}练习，状态是{stage}。"
              f"围绕“{hint}”给出一条可执行的学习建议和一个自检问题。"
              "只用简体中文，不超过100字。不提供答案、代码、命令、链接或具体数值。")
    response = httpx.post("http://127.0.0.1:11434/api/generate",
                          json=dict(model=model, prompt=prompt, stream=False, keep_alive="2m",
                                    options=dict(num_ctx=1024, num_predict=150, temperature=0.2)),
                          timeout=45, trust_env=False)
    response.raise_for_status()
    text = response.json()["response"].strip()
    if not 10 <= len(text) <= 350 or any(x in text for x in ("<", "`", "://")):
        raise ValueError("invalid coaching response")
    return text


@router.post("/practice/{item}/coach")
def coach(item: int, data: dict, r: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    step = data.get("step")
    check(type(step) is int and 1 <= step <= 3, "请选择提示层级")
    with snapshot() as (c, _):
        user, _ = identity(c, r)
        require(user)
        version, q = release(c, item)
        check(version == data.get("version"), "题目已更新，请刷新")
        allow_coaching(c, user)
        tries, solved = c.execute("""select count(*),max(correct) from trials
            where login=? and item=? and version=?""", (user, item, version)).fetchone()
        r.state.audit_target = f"P{item} · 提示 {step}"
    guide = GUIDES.get(q.get("kind"), GUIDES["general"])
    stage = "已完成，正在复盘" if solved else "多次尝试" if tries >= 2 else "首次尝试" if tries else "准备练习"
    hint = guide[step] if not solved else ("复述自己的思路。", "找一个容易出错的边界条件。", "尝试用另一种方法验证结论。")[step-1]
    result = dict(stage=stage, hint=hint, advice=None, source="分步提示")
    model = os.getenv("CR_COACH_MODEL", "").strip()
    if not data.get("ai") or not model:
        if data.get("ai"):
            result["source"] = "未配置本地模型，使用分步提示"
        return result
    if not slot.acquire(False):
        return {**result, "source": "本地模型忙，使用分步提示"}
    try:
        level = q.get("difficulty")
        result["advice"] = infer(model, guide[0], level if level in LEVELS else "基础", stage, hint)
        result["source"] = "本地 AI · 建议仅供参考"
    except (httpx.HTTPError, ValueError, AttributeError, TypeError, KeyError):
        result["source"] = "模型暂不可用，使用分步提示"
    finally:
        slot.release()
    return result


def allow_coaching(c, user):
    require(not c.execute("""select 1 from members m join events e on m.event=e.id
                  join entries a on a.event=m.event and a.name=m.name
                  where m.login=? and a.status='已通过' and e.phase in ('比赛中','封榜中')
                  and not exists(select 1 from trash where kind='event' and ref=e.id)""",
                  (user,)).fetchone())
