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
import { art, PracticeShortcuts, Orbit, Cover } from "./components/Art";
import type { Summary } from "./api";
import { useData, type Q } from "./Training";
import { states, type List } from "./MyLabs";
import { useEffect, useState } from "react";
import { date } from "./Flow";
export function Listing({
  items,
  go,
}: {
  items: Summary[];
  go: (id: number) => void;
}) {
  return (
    <div className="cards">
      {items.map((c) => (
        <a
          key={c.id}
          className="surface eventCard card"
          href={"#/events/" + c.id}
        >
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
                {c.pausedAt ? "已暂停" : c.hold ? "暂缓开赛" : c.phase}
              </span>
              <small>{c.mode === "team" ? "团队赛" : "个人赛"}</small>
              {c.registrationStatus && (
                <small className="signed">
                  {c.registrationStatus === "已通过"
                    ? "已报名"
                    : c.registrationStatus}
                </small>
              )}
              <ArrowUpRight className="push" />
            </div>
            <h3>{c.title}</h3>
            <small className="row">
              <CalendarDays />
              {date(c.start)}
              <Users />
              {c.count} {c.mode === "team" ? "队" : "人"}
            </small>
          </div>
        </a>
      ))}
      {!items.length && <p>暂无符合条件的赛事</p>}
    </div>
  );
}
function time(n: number) {
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .map((x) => String(x).padStart(2, "0"))
    .slice(n >= 3600 ? 0 : 1)
    .join(":");
}
export function Home({
  user,
  list,
  go,
  labs,
}: {
  user: string | null;
  list: Summary[];
  go: (n: number) => void;
  labs?: List;
}) {
  const guest = !user;
  const { data, error } = useData<Q[]>("practice");
  const tasks = data || [],
    tried = tasks
      .filter((q) => q.passed === 0)
      .sort((a, b) => (b.last || 0) - (a.last || 0)),
    done = tasks.filter((q) => q.passed === 1);
  const recent = (
    tried.length ? tried : tasks.filter((t) => t.passed === null)
  ).slice(0, 3);
  const all = [...new Set(tasks.map((t) => t.category).filter(Boolean))];
  const preferred = [
    /^web/i,
    /^crypto/i,
    /^reverse/i,
    /^misc/i,
    /日志/,
  ].flatMap((r) => all.filter((c) => r.test(c)));
  const shortcuts = [...new Set([...preferred, ...all])].slice(0, 3);
  const chooseCategory = (cat: string) => {
    sessionStorage.removeItem("selectedPractice");
    sessionStorage.setItem("cr.category", cat);
    go(-4);
  };
  const pct = Math.round((100 * done.length) / (tasks.length || 1));
  const contests = list.filter((c) => c.phase !== "草稿");
  const match = contests.find(
    (c) =>
      !c.judge &&
      c.registrationStatus === "已通过" &&
      ["比赛中", "封榜中"].includes(c.phase),
  );
  const [tick, set] = useState(0);
  useEffect(() => {
    const start = Date.now();
    set(0);
    const id = setInterval(
      () => set(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(id);
  }, [list, labs]);
  const now = Math.max(labs?.now || 0, list[0]?.now || 0) + tick;
  const active = labs?.rows.filter((l) => !l.expires || l.expires > now) || [];
  const manage = () => window.dispatchEvent(new Event("labs-show"));
  return (
    <>
      {guest ? (
        <>
          <section className="hero arrival">
            {landscape}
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
            <Orbit categories={shortcuts} choose={chooseCategory} />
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
                        contests.filter((c) =>
                          ["比赛中", "封榜中"].includes(c.phase),
                        ).length,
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
              <h1>欢迎回来，{user}</h1>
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
                  {match
                    ? match.pausedAt
                      ? "已暂停"
                      : match.phase
                    : "日常训练"}
                </div>
                <h2>{match?.title || recent[0]?.title || "探索下一道题"}</h2>
                <div className="row countdown">
                  {match ? (
                    <>
                      <Clock3 />{" "}
                      {match.finish ? (
                        <b>
                          剩余{" "}
                          {time(
                            Math.max(0, match.finish - (match.pausedAt ?? now)),
                          )}
                        </b>
                      ) : (
                        "手动赛程"
                      )}
                      <span />
                      <Users /> {match.team}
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
                  {match
                    ? match.pausedAt
                      ? "查看比赛"
                      : "继续比赛"
                    : recent.length
                      ? tried.length
                        ? "继续练习"
                        : "开始练习"
                      : "浏览题库"}
                  <ArrowRight />
                </a>
              </div>
              <div className="featureLinks" role="group" aria-label="题库方向">
                <PracticeShortcuts
                  categories={shortcuts}
                  choose={chooseCategory}
                />
              </div>
            </section>
            <section className="surface pad labs">
              <div className="between">
                <h2>
                  我的环境 <small className="count">{active.length}</small>
                </h2>
                <button className="link" onClick={manage}>
                  管理 <ChevronRight />
                </button>
              </div>
              {active.slice(0, 2).map((l) => (
                <div className="envRow" key={l.task + "-" + l.event}>
                  <span className="tile">
                    <Box />
                  </span>
                  <div>
                    <b>{l.title}</b>
                    <small className="row">
                      <i />
                      {states[l.status]}{" "}
                      {l.position
                        ? " · 第 " + l.position + " 位"
                        : l.expires
                          ? " · " + time(l.expires - now)
                          : ""}
                    </small>
                  </div>
                  {l.status === "running" && labs?.online ? (
                    <a
                      className="btn compact push"
                      href={"#/room/" + l.id}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      进入 <ExternalLink />
                    </a>
                  ) : (
                    <button className="btn compact push" onClick={manage}>
                      查看
                    </button>
                  )}
                </div>
              ))}
              {!labs ? (
                <p>暂无同步数据，请打开环境管理查看。</p>
              ) : (
                !active.length && (
                  <p>
                    在<a href="#/practice">题库</a>
                    启动动态题后，可以从这里进入环境。
                  </p>
                )
              )}
            </section>
            <section className="surface pad recent">
              <div className="between">
                <h2>{tried.length ? "继续练习" : "最新练习"}</h2>
                <a className="link" href="#/practice">
                  全部题目 <ArrowRight />
                </a>
              </div>
              {recent.map((q, i) => (
                <a key={q.id} className="recentRow" href={"#/practice/" + q.id}>
                  <span className="category" data-category={q.category}>
                    {q.category}
                  </span>
                  <b>{q.title}</b>
                  <small className={"level d" + q.difficulty}>
                    {q.difficulty}
                  </small>
                  <small className="push">
                    {q.last ? date(q.last) : "未开始"}
                  </small>
                  <ChevronRight />
                </a>
              ))}
              {!recent.length && (
                <p>
                  {error ||
                    (!data
                      ? "读取题库…"
                      : !tasks.length
                        ? "暂无公开练习"
                        : done.length === tasks.length
                          ? "全部练习已完成。"
                          : "暂无进行中的练习，去题库开始下一题。")}
                </p>
              )}
            </section>
            <section className="surface pad progress">
              <div className="between">
                <h2>练习进度</h2>
                <a className="link" href="#/growth">
                  个人中心 →
                </a>
              </div>
              <div className="progressChart">
                <div
                  className="ring"
                  style={{
                    background:
                      "conic-gradient(var(--accent) " +
                      pct +
                      "%,#dc9f43 0 " +
                      (100 * (done.length + tried.length)) /
                        (tasks.length || 1) +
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
      <Listing
        go={go}
        items={[...contests]
          .sort(
            (a, b) =>
              Number(b.phase === "报名中" && !b.team) -
              Number(a.phase === "报名中" && !a.team),
          )
          .slice(0, 3)}
      />
    </>
  );
}

// A contour field linking the flag waypoint to the training categories.
const landscape = (
  <svg
    className="landscape"
    viewBox="0 0 900 340"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="field">
        <stop stopColor="#13b586" stopOpacity="0" />
        <stop offset=".26" stopColor="#14b38e" />
        <stop offset=".54" stopColor="#6198ef" />
        <stop offset=".88" stopColor="#8579df" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="pennant" x2="1" y2="1">
        <stop stopColor="#42e8aa" />
        <stop offset="1" stopColor="#008b70" />
      </linearGradient>
    </defs>
    <g fill="none" stroke="url(#field)" strokeWidth="1">
      {Array.from({ length: 36 }, (_, i) => (
        <path
          key={i}
          opacity={0.64 - i * 0.013}
          d={
            "M0 " +
            (226 + i * 2.7) +
            " C126 " +
            (291 + i * 1.5) +
            " 156 " +
            (132 + i * 4.9) +
            " 250 " +
            (132 + i * 4.2) +
            " S375 " +
            (277 - i * 2.4) +
            " 492 " +
            (180 + i * 2.7) +
            " S729 " +
            (73 + i * 3) +
            " 900 " +
            (93 + i * 2)
          }
        />
      ))}
    </g>
    <g transform="translate(249 132)">
      <ellipse rx="26" ry="8" fill="none" stroke="#0ab38f" opacity=".5" />
      <ellipse rx="14" ry="4.5" fill="#14b595" opacity=".35" />
      <path
        d="M0 0V-60"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M1 -57 C21 -68 32 -42 58 -54 L48 -39 L57 -24 C33 -10 19 -38 1 -25Z"
        fill="url(#pennant)"
      />
      <path d="M11 -43l7 -5 7 6 -7 5Z" fill="white" />
    </g>
    {[
      [139, 113],
      [358, 70],
      [382, 256],
      [180, 292],
      [525, 98],
    ].map(([x, y], i) => (
      <g
        transform={"translate(" + x + " " + y + ")"}
        key={x}
        fill={i % 2 ? "#8384ec" : "#12af8e"}
      >
        <path d="M0 -7 Q1 -1 7 0 Q1 1 0 7 Q-1 1 -7 0 Q-1 -1 0 -7" />
      </g>
    ))}
    <path
      d="M112 198 Q165 202 189 177 T249 132"
      fill="none"
      stroke="currentColor"
      strokeDasharray="3 5"
      opacity=".6"
    />
  </svg>
);
