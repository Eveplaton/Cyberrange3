import crystal from "../public/crystal.png?inline";
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  CalendarDays,
  ChevronRight,
  Clock3,
  Users,
  Trophy,
  Activity,
  BookOpen,
  ExternalLink,
} from "lucide-react";
import { tasks, time, type Contest } from "./data";
import type { View } from "./state";
import { art, PracticeShortcuts, Cover, Orbit } from "./Art";

export function Cards({ items, v }: { items: Contest[]; v: View }) {
  return (
    <div className="cards">
      {items.map((c) => (
        <a key={c.id} className="surface eventCard" href={"#/events/" + c.id}>
          <Cover id={c.id} />
          <div className="pad stack">
            <div className="row">
              <span
                className={
                  "badge " +
                  (c.phase === "已结束"
                    ? "neutral"
                    : c.phase === "报名中"
                      ? "blue"
                      : "")
                }
              >
                {c.phase}
              </span>
              <small>{c.mode}</small>
              {!v.guest && c.joined && <small className="signed">已报名</small>}
              <ArrowUpRight className="push" />
            </div>
            <h3>{c.name}</h3>
            <small className="row">
              <CalendarDays />
              {c.date}
              <Users />
              {c.count} {c.mode === "团队赛" ? "队" : "人"}
            </small>
          </div>
        </a>
      ))}
      {!items.length && <p>暂无符合条件的赛事</p>}
    </div>
  );
}
export function Home({ v }: { v: View }) {
  const { guest, active, tick, done } = v;
  const contests = v.list.filter(
    (c) => c.phase !== "草稿" && !v.hidden.includes(c.id),
  );
  const match = contests.find(
    (c) => c.joined && c.phase === "比赛中" && v.live,
  );
  const tried = tasks.filter(
    (t) =>
      !done.includes(t.id) &&
      ([1001, 1002, 1004].includes(t.id) || v.history["0-" + t.id]),
  );
  const recent = tried.slice(0, 3);
  const chooseCategory = (cat: string) => {
    v.filter({
      cat,
      query: "",
      status: "",
      type: "",
      level: "",
      favorite: false,
      page: 0,
    });
    v.go("practice");
  };
  const pct = Math.round((100 * done.length) / tasks.length);
  return (
    <>
      {guest ? (
        <>
          <section className="hero">
            <div>
              <div className="caps">
                <i /> CYBERRANGE　/　CTF PLATFORM
              </div>
              <h1>
                探索边界，
                <br />
                <em>挑战未知。</em>
              </h1>
              <p>网络安全竞赛与实训平台</p>
              <div className="row">
                <a className="btn primary big" href="#/events">
                  进入比赛大厅 <ArrowRight />
                </a>
                <a className="btn big" href="#/practice">
                  浏览题库
                </a>
              </div>
            </div>
            <Orbit crystal={crystal} choose={chooseCategory} />
          </section>
          <div className="stats surface">
            {[Trophy, CalendarDays, Activity, Users].map((Icon, i) => (
              <div key={i}>
                <Icon />
                <div>
                  <small>
                    {["公开赛事", "报名中", "比赛进行中", "参赛单位"][i]}
                  </small>
                  <strong>
                    {
                      [
                        contests.length,
                        contests.filter((c) => c.phase === "报名中").length,
                        contests.filter((c) => c.phase === "比赛中").length,
                        contests.reduce((s, c) => s + c.count, 0),
                      ][i]
                    }
                  </strong>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="title between">
            <div>
              <h1>欢迎回来，Alice</h1>
              <p>继续你的网络安全训练</p>
            </div>
            <a className="btn" href="#/mine">
              <Trophy /> 我的比赛
            </a>
          </div>
          <div className="dashboard">
            <section className="feature surface">
              {art}
              <div className="featureCopy">
                <div className="row">
                  <i />
                  {match ? "比赛进行中" : "日常训练"}
                </div>
                <h2>{match?.name || recent[0]?.name || "探索下一道题"}</h2>
                <div className="row countdown">
                  {match ? (
                    <>
                      <Clock3 /> 剩余 <b>{time(9256 - tick)}</b>
                      <span />
                      <Users /> Mint Lab
                    </>
                  ) : (
                    <>
                      <BookOpen />
                      {done.length} / {tasks.length} 已完成
                    </>
                  )}
                </div>
                <a
                  className="btn big"
                  href={
                    match
                      ? "#/events/" + match.id
                      : recent.length
                        ? "#/practice/" + recent[0].id
                        : "#/practice"
                  }
                >
                  {match ? "继续比赛" : recent.length ? "继续练习" : "浏览题库"}
                  <ArrowRight />
                </a>
              </div>
              <div className="featureLinks" role="group" aria-label="题库方向">
                <PracticeShortcuts choose={chooseCategory} />
              </div>
            </section>
            <section className="surface pad labs">
              <div className="between">
                <h2>
                  我的环境 <small className="count">{active.length}</small>
                </h2>
                <button className="link" onClick={() => v.show("labs")}>
                  管理 <ChevronRight />
                </button>
              </div>
              {active.slice(0, 2).map((l) => (
                <div className="envRow" key={l.task + "-" + l.event}>
                  <span className="tile">
                    <Box />
                  </span>
                  <div>
                    <b>{tasks.find((t) => t.id === l.task)?.name}</b>
                    <small className="row">
                      <i />
                      运行中 <span>·</span> {time(l.end - tick)}
                    </small>
                  </div>
                  <button
                    className="btn compact push"
                    onClick={() => v.go("room/" + l.event + "/" + l.task)}
                  >
                    进入 <ExternalLink />
                  </button>
                </div>
              ))}
              {!active.length && (
                <p>
                  在<a href="#/practice">题库</a>
                  启动动态题后，可以从这里进入环境。
                </p>
              )}
            </section>
            <section className="surface pad recent">
              <div className="between">
                <h2>继续练习</h2>
                <a className="link" href="#/practice">
                  全部题目 <ArrowRight />
                </a>
              </div>
              {recent.map((q, i) => (
                <a key={q.id} className="recentRow" href={"#/practice/" + q.id}>
                  <span className="category" data-category={q.cat}>
                    {q.cat}
                  </span>
                  <b>{q.name}</b>
                  <small className={"level d" + q.level}>{q.level}</small>
                  <small className="push">
                    {["12 分钟前", "2 小时前", "昨天"][i]}
                  </small>
                  <ChevronRight />
                </a>
              ))}
              {!recent.length && (
                <p>
                  {done.length === tasks.length
                    ? "全部练习已完成。"
                    : "暂无进行中的练习，去题库开始下一题。"}
                </p>
              )}
            </section>
            <section className="surface pad progress">
              <h2>练习进度</h2>
              <div className="progressChart">
                <div
                  className="ring"
                  style={{
                    background:
                      "conic-gradient(var(--accent) " +
                      pct +
                      "%,#dc9f43 0 " +
                      (100 * (done.length + tried.length)) / tasks.length +
                      "%,var(--line) 0)",
                  }}
                >
                  <strong>{pct}%</strong>
                </div>
                <div className="stack">
                  {[
                    ["已完成", done.length],
                    ["尝试中", tried.length],
                    ["未开始", tasks.length - done.length - tried.length],
                  ].map(([label, n], i) => (
                    <div className="row" key={label}>
                      <i className={"dot" + i} />
                      {label}
                      <b className="push">{n}</b>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </>
      )}
      <div className="between sectionTitle">
        <h2>{guest ? "近期赛事" : "推荐赛事"}</h2>
        <a className="link" href="#/events">
          查看全部 <ArrowRight />
        </a>
      </div>
      <Cards
        v={v}
        items={contests.filter((c) => guest || !c.joined).slice(0, 3)}
      />
    </>
  );
}
