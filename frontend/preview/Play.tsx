import { useState } from "react";
import {
  CheckCircle2,
  Circle,
  CircleDashed,
  Star,
  Box,
  ArrowLeft,
  Clock3,
  Check,
  ArrowUpRight,
  Trophy,
  Flag,
} from "lucide-react";
import { tasks, categories, levels, time, type Task } from "./data";
import type { View } from "./state";
import { Find, Pick, Pager, Modal } from "../components/ui";
import { Cards } from "./Home";
function Tabs({
  counts,
  items,
  value,
  on,
}: {
  counts?: number[];
  items: string[];
  value: string;
  on: (s: string) => void;
}) {
  return (
    <div className="tabs">
      {items.map((x, i) => (
        <button aria-pressed={x === value} key={x} onClick={() => on(x)}>
          {x}
          {counts && (
            <span className="tabNum" aria-hidden="true">
              {counts[i]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
function Favorite({ v, q }: { v: View; q: Task }) {
  const on = !v.guest && v.saved.includes(q.id);
  return (
    <button
      className="icon star"
      aria-label={(on ? "取消收藏" : "收藏") + q.name}
      aria-pressed={on}
      onClick={() =>
        v.guest
          ? v.show("profile")
          : v.save(on ? v.saved.filter((i) => i !== q.id) : [q.id, ...v.saved])
      }
    >
      <Star fill={on ? "currentColor" : "none"} />
    </button>
  );
}
export function Practice({ v }: { v: View }) {
  const f = v.filters;
  function change(p: Partial<typeof f>) {
    v.filter({ ...f, page: 0, ...p });
  }
  const t = tasks.find((q) => q.id === Number(v.id));
  if (t)
    return (
      <>
        <a href="#/practice" className="link">
          <ArrowLeft />
          返回题库
        </a>
        <div className="between title">
          <h1>{t.name}</h1>
          <Favorite v={v} q={t} />
        </div>
        <Detail key={t.id} v={v} q={t} />
      </>
    );
  const state = (q: Task) =>
    v.guest
      ? "未开始"
      : v.done.includes(q.id)
        ? "已完成"
        : v.history["0-" + q.id] || [1001, 1002, 1004].includes(q.id)
          ? "尝试中"
          : "未开始";
  const filtered = tasks.filter(
    (q) =>
      (!f.favorite || v.saved.includes(q.id)) &&
      (!f.level || f.level === q.level) &&
      (!f.type || f.type === (q.docker ? "Docker" : "静态题")) &&
      (f.cat === "全部" || q.cat === f.cat) &&
      (!f.status || state(q) === f.status) &&
      ("P" + q.id + q.name + q.cat + (q.docker ? "Docker" : "静态题"))
        .toLowerCase()
        .includes(f.query.trim().toLowerCase()),
  );
  const page = Math.min(
    f.page,
    Math.max(0, Math.ceil(filtered.length / 10) - 1),
  );
  return (
    <>
      <div className="between title">
        <div>
          <h1>题库</h1>
          <p>
            共 {tasks.length} 道题目
            {!v.guest && "　·　已完成 " + v.done.length + " 道"}
          </p>
        </div>
        <button
          className="btn"
          aria-pressed={f.favorite}
          onClick={() =>
            v.guest ? v.show("profile") : change({ favorite: !f.favorite })
          }
        >
          <Star />
          我的收藏
        </button>
      </div>
      <div className="controls">
        <Find
          value={f.query}
          change={(query) => change({ query })}
          hint="搜索题目、编号或标签"
        />
        <Pick
          name="难度"
          value={f.level}
          items={levels}
          change={(level) => change({ level })}
        />
        <Pick
          name="状态"
          value={f.status}
          items={["已完成", "尝试中", "未开始"]}
          change={(status) => change({ status })}
        />
        <Pick
          name="类型"
          value={f.type}
          items={["Docker", "静态题"]}
          change={(type) => change({ type })}
        />
      </div>
      <Tabs
        items={["全部", ...categories]}
        value={f.cat}
        on={(cat) => change({ cat })}
      />
      <div className="surface table">
        <div className="qrow head">
          {["状态", "编号", "题目名称", "方向", "难度", "通过人数", "收藏"].map(
            (x) => (
              <span key={x}>{x}</span>
            ),
          )}
        </div>
        {filtered.slice(page * 10, page * 10 + 10).map((q) => (
          <div key={q.id} className="qrow">
            <span className={"row s" + state(q)}>
              {state(q) === "已完成" ? (
                <CheckCircle2 />
              ) : state(q) === "尝试中" ? (
                <CircleDashed />
              ) : (
                <Circle />
              )}
              <span>{state(q)}</span>
            </span>
            <small>P{q.id}</small>
            <a href={"#/practice/" + q.id} className="row">
              <b>{q.name}</b>
              {q.docker && (
                <small className="row docker">
                  <Box />
                  Docker
                </small>
              )}
            </a>
            <span className="category" data-category={q.cat}>
              {q.cat}
            </span>
            <span className={"level d" + q.level}>{q.level}</span>
            <span>{q.count}</span>
            <Favorite q={q} v={v} />
          </div>
        ))}
        {!filtered.length && (
          <div className="pad">
            没有匹配的题目{" "}
            <button
              className="link"
              onClick={() =>
                change({
                  cat: "全部",
                  query: "",
                  type: "",
                  level: "",
                  status: "",
                  favorite: false,
                })
              }
            >
              清除筛选
            </button>
          </div>
        )}
      </div>
      <Pager
        page={page}
        total={filtered.length}
        size={10}
        go={(page) => change({ page })}
      />
    </>
  );
}
function Detail({ v, q, event = 0 }: { v: View; q: Task; event?: number }) {
  const id = event + "-" + q.id,
    lab = v.active.find((l) => l.event === event && l.task === q.id),
    passed = event ? v.solved.includes(id) : v.done.includes(q.id);
  const [answer, fill] = useState("");
  const results = v.history[id] || [];
  return (
    <div className={event ? "stack" : "split"}>
      <section className="surface pad stack">
        <div className="row">
          <span className="category" data-category={q.cat}>
            {q.cat}
          </span>
          <span className={"level d" + q.level}>{q.level}</span>
          <small>{event ? q.points + " pts" : "P" + q.id}</small>
        </div>
        <h3>题目描述</h3>
        <p className="bodycopy">{q.prompt}</p>
        <small>本地交互预览 · 使用示例 Flag 测试提交流程</small>
        <code>flag{"{" + q.answer + "}"}</code>
      </section>
      <div className="stack">
        {v.guest ? (
          <button className="btn primary" onClick={() => v.show("profile")}>
            登录后练习
          </button>
        ) : (
          <>
            {q.docker && (
              <div className="surface pad stack">
                <h3 className="row">
                  <Box />
                  动态环境
                </h3>
                {lab ? (
                  <>
                    <small>运行中 · 剩余 {time(lab.end - v.tick)}</small>
                    <a className="btn" href={"#/room/" + event + "/" + q.id}>
                      进入环境
                      <ArrowUpRight />
                    </a>
                  </>
                ) : (
                  <button
                    className="btn big"
                    onClick={() =>
                      v.setLabs([
                        ...v.active,
                        { task: q.id, event, end: v.tick + 1800, renew: 0 },
                      ])
                    }
                  >
                    启动模拟环境
                  </button>
                )}
              </div>
            )}
            <form
              className="surface pad stack"
              onSubmit={(e) => {
                e.preventDefault();
                const ok = answer.trim() === "flag{" + q.answer + "}";
                if (ok) {
                  if (event) v.record([...v.solved, id]);
                  else v.solve([...v.done, q.id]);
                }
                v.log({
                  ...v.history,
                  [id]: [ok ? "回答正确" : "回答错误，请重试", ...results],
                });
                fill("");
              }}
            >
              <h3>提交 Flag</h3>
              <input
                disabled={passed}
                aria-label="Flag"
                placeholder="flag{...}"
                value={answer}
                onChange={(e) => fill(e.target.value)}
              />
              <button
                className="btn primary"
                disabled={passed || !answer.trim()}
              >
                {passed ? "已完成" : "提交答案"}
              </button>
              <div role="status">
                {results.map((r, i) => (
                  <p key={i}>
                    #{results.length - i}　{r}
                  </p>
                ))}
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
export function Lobby({ v }: { v: View }) {
  const [status, pick] = useState("全部");
  const mine = v.page === "mine";
  const visible = v.list.filter(
    (c) =>
      !v.hidden.includes(c.id) && c.phase !== "草稿" && (!mine || c.joined),
  );
  const options = ["全部", "比赛中", "报名中", "已结束"];
  const shown = (phase: string) =>
    visible.filter((c) => phase === "全部" || phase === c.phase);
  return (
    <div className="lobby">
      <h1>{mine ? "我的比赛" : "比赛大厅"}</h1>
      <Tabs
        items={options}
        value={status}
        on={pick}
        counts={options.map((s) => shown(s).length)}
      />
      <Cards v={v} items={shown(status)} />
    </div>
  );
}
export function Arena({ v }: { v: View }) {
  const [tab, choose] = useState("赛题");
  const c = v.match;
  if (!c) return <a href="#/events">返回比赛大厅</a>;
  const done = (q: Task) => v.solved.includes(c.id + "-" + q.id),
    n = tasks.filter(done).length,
    score = tasks.filter(done).reduce((a, q) => a + q.points, 0);
  const playing = c.joined && !v.guest && v.live && c.phase === "比赛中";
  const ranks = [
    ["NorthStar", 1850],
    ["ByteFlow", 1360],
    ["Echo", 1180],
    ["Mint Lab", score],
    ["Null", 420],
    ["Daybreak", 280],
  ].sort((a, b) => Number(b[1]) - Number(a[1]));
  return (
    <>
      <a className="link" href="#/events">
        <ArrowLeft />
        比赛大厅
      </a>
      <div className="between title wrap">
        <h1>{c.name}</h1>
        <span className="row badge">
          {c.phase}
          {playing && (
            <>
              <Clock3 />
              {time(9256 - v.tick)}
            </>
          )}
        </span>
      </div>
      {!playing ? (
        <div className="surface pad stack">
          <h2>{c.mode}</h2>
          <p>
            {c.date}　·　{c.count} {c.mode === "团队赛" ? "支队伍" : "人"}
          </p>
          {v.guest ? (
            <button className="btn" onClick={() => v.show("profile")}>
              登录预览
            </button>
          ) : c.phase === "报名中" ? (
            <button
              className="btn primary"
              disabled={c.joined}
              onClick={() =>
                v.update({ ...c, joined: true, count: c.count + 1 })
              }
            >
              {c.joined ? "已报名" : "模拟报名"}
            </button>
          ) : (
            <p>当前赛事未开放答题。</p>
          )}
        </div>
      ) : (
        <>
          <div className="stats surface">
            {[Trophy, Flag, Check, Box].map((Icon, i) => (
              <div key={i}>
                <Icon />
                <div>
                  <small>{["我的积分", "当前排名", "已解题", "队伍"][i]}</small>
                  <strong>
                    {
                      [
                        score,
                        "#" + (ranks.findIndex((r) => r[0] === "Mint Lab") + 1),
                        n + " / " + tasks.length,
                        "Mint Lab",
                      ][i]
                    }
                  </strong>
                </div>
              </div>
            ))}
          </div>
          <Tabs
            items={["赛题", "积分榜", "公告", "提交记录", "WriteUp"]}
            value={tab}
            on={choose}
          />
          {tab === "赛题" ? (
            categories.map((cat) => {
              const items = tasks.filter((q) => q.cat === cat);
              return (
                <section key={cat}>
                  <h2 className="row group">
                    {cat}
                    <small>
                      {items.filter(done).length} / {items.length}
                    </small>
                  </h2>
                  <div className="tasks">
                    {items.map((q) => (
                      <a
                        key={q.id}
                        className={
                          "surface pad stack task " + (done(q) ? "solved" : "")
                        }
                        href={"#/events/" + c.id + "/task/" + q.id}
                      >
                        <div className="between">
                          <span className="category" data-category={cat}>
                            {cat}
                          </span>
                          <b>{q.points} pts</b>
                        </div>
                        <h3>{q.name}</h3>
                        <small className="row">
                          {done(q) ? (
                            <>
                              <Check />
                              已完成
                            </>
                          ) : q.docker ? (
                            <>
                              <Box /> Docker
                            </>
                          ) : (
                            "静态题"
                          )}
                          <ArrowUpRight className="push" />
                        </small>
                      </a>
                    ))}
                  </div>
                </section>
              );
            })
          ) : tab === "积分榜" ? (
            <div className="surface table">
              {ranks.map(([name, points], i) => (
                <div
                  key={name}
                  className={
                    "rank row " + (name === "Mint Lab" ? "solved" : "")
                  }
                >
                  #{i + 1}　
                  <b>
                    {name}
                    {name === "Mint Lab" ? " · 本队" : ""}
                  </b>
                  <span className="push">{points} pts</span>
                </div>
              ))}
            </div>
          ) : tab === "提交记录" ? (
            <section className="surface pad stack">
              {tasks
                .filter((q) => done(q) || v.history[c.id + "-" + q.id])
                .map((q) => (
                  <p key={q.id}>
                    {q.name} · {v.history[c.id + "-" + q.id]?.[0] || "回答正确"}
                  </p>
                ))}
            </section>
          ) : (
            <p className="surface pad">
              {tab === "公告"
                ? "欢迎参加校园网络安全挑战赛，比赛结束后开放 WriteUp 提交。"
                : "比赛结束后可按题提交 Markdown 或 PDF。"}
            </p>
          )}
          {v.queryTask && !v.panel && (
            <Modal
              drawer
              title={v.queryTask.name}
              close={() => v.go("events/" + c.id)}
            >
              <Detail v={v} q={v.queryTask} event={c.id} />
            </Modal>
          )}
        </>
      )}
    </>
  );
}
