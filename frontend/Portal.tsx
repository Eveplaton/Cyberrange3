import { Latest, Monitor } from "./Training";
import { Security } from "./Security";
import { Audit } from "./Audit";
import { ScrollText } from "lucide-react";
import { Library } from "./Library";
import { BookOpen } from "lucide-react";
import { useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  Flag,
  UsersRound,
  Trophy,
  LayoutDashboard,
  Shield,
  CalendarRange,
  Activity,
} from "lucide-react";
import { Crystal } from "./Crystal";
import { Users } from "./Users";
import type { Summary, Access, Open, Game } from "./api";
import { date } from "./Flow";
type Props = {
  s: Access;
  list: Summary[];
  go: (id: number) => void;
  open: Open;
};
export function Brand() {
  return (
    <a href="#/" className="brand">
      <svg viewBox="0 0 40 40" width="37" height="37" aria-hidden="true">
        <path
          fill="#073c34"
          d="M20 0 37 10 29 15 20 10 11 15V25L20 30 29 25 37 30 20 40 3 30V10Z"
        />
        <path fill="#04bc88" d="M20 13 32 20 20 27 14 23.5 20 20 14 16.5Z" />
      </svg>
      Cyberrange
    </a>
  );
}
export function Cover({ id }: { id: number }) {
  return (
    <div className={"cover color" + (id % 3)} aria-hidden="true">
      <svg viewBox="0 0 360 150" preserveAspectRatio="xMidYMid slice">
        {Array.from({ length: 44 }, (_, i) => (
          <ellipse
            key={i}
            cx={244 + i * 0.8}
            cy="80"
            rx={132 + i * 0.5}
            ry={34 + i * 0.98}
            transform={`rotate(${i * 2.3 + id * 41} 245 80)`}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.25 + i * 0.013}
            strokeWidth=".85"
          />
        ))}
      </svg>
      <div>
        CTF <em>/ {String(id).padStart(2, "0")}</em>
      </div>
    </div>
  );
}
export function Listing({
  items,
  go,
}: {
  items: Summary[];
  go: (id: number) => void;
}) {
  return (
    <div className="listings">
      {items.map((x) => (
        <button className="card event" key={x.id} onClick={() => go(x.id)}>
          <Cover id={x.id} />
          <div className="info">
            <span>
              <b data-phase={x.phase}>{x.phase}</b>
              {x.mode === "solo" ? "个人赛" : "团队赛"}{" "}
              {x.judge ? " · 可管理" : ""}
              <ArrowUpRight size={19} />
            </span>
            <h3>{x.title}</h3>
            <span>
              <CalendarDays size={15} />
              {x.start ? date(x.start) + " – " + date(x.finish) : "手动赛程"}
            </span>
            <span>
              <UsersRound size={15} />
              {x.count} {x.mode === "solo" ? "人" : "支队伍"}
              {x.team ? " · " + x.team : ""}
            </span>
          </div>
        </button>
      ))}
      {!items.length && <article>暂无符合条件的赛事</article>}
    </div>
  );
}
export function Home({ s, list, go, open }: Props) {
  const events = list.filter((x) => x.phase !== "草稿");
  const stats = [
    ["公开赛事", events.length, Trophy],
    [
      "报名中",
      events.filter((x) => x.phase === "报名中").length,
      CalendarRange,
    ],
    [
      "比赛进行中",
      events.filter((x) => ["比赛中", "封榜中"].includes(x.phase)).length,
      Activity,
    ],
    ["参赛单位", events.reduce((n, x) => n + x.count, 0), UsersRound],
  ] as const;
  return (
    <>
      <div className="hero">
        <div className="intro">
          <div className="kicker">
            <i /> CYBERRANGE　/　CTF PLATFORM
          </div>
          <h1>
            探索边界，
            <br />
            <em>挑战未知。</em>
          </h1>
          <p>网络安全竞赛与实训平台</p>
          <div className="heroButtons">
            <button className="green" onClick={() => go(-2)}>
              进入比赛大厅
              <ArrowRight size={18} />
            </button>
            <button onClick={() => go(-4)}>进入题库</button>
            {s.rights[2] ? (
              <button onClick={() => open("创建赛事")}>＋ 创建赛事</button>
            ) : (
              <button
                onClick={() =>
                  document.getElementById("calendar")?.scrollIntoView({
                    behavior: matchMedia("(prefers-reduced-motion: reduce)")
                      .matches
                      ? "instant"
                      : "smooth",
                  })
                }
              >
                浏览赛事 <ArrowUpRight size={17} />
              </button>
            )}
          </div>
        </div>
        <Crystal />
      </div>
      <div className="numbers">
        {stats.map(([title, n, Icon]) => (
          <div key={title}>
            <i>
              <Icon size={22} />
            </i>
            <div>
              <small>{title}</small>
              <strong key={n}>{n}</strong>
            </div>
          </div>
        ))}
      </div>
      <Latest key={s.user} go={go} />
      <div className="rowTitle" id="calendar">
        <div>
          <div className="eyebrow">COMPETITIONS</div>
          <h2>{s.user ? "最近赛事" : "赛事速览"}</h2>
        </div>
        <button onClick={() => go(-2)}>
          查看全部 <ArrowRight size={16} />
        </button>
      </div>
      <Listing items={(s.user ? list : events).slice(0, 3)} go={go} />
    </>
  );
}
export function Desk({ s, list, go, open }: Props) {
  const [page, set] = useState("工作概览");
  const managed = list.filter((x) => x.judge);
  return (
    <div className="desk">
      <aside>
        <small>ADMINISTRATION</small>
        {(
          [
            ["工作概览", LayoutDashboard],
            ["赛事管理", Flag],
            ...(s.rights[6] || s.rights[7]
              ? [["环境管理", Activity] as const]
              : []),
            ...(s.user === "admin" ? [["安全中心", Shield] as const] : []),
            ...(s.rights[4] ? [["审计日志", ScrollText] as const] : []),
            ...(s.rights[3] ? [["公共题库", BookOpen] as const] : []),
            ...(s.rights[0] || s.rights[1]
              ? [["账号与权限", Shield] as const]
              : []),
          ] as const
        ).map(([title, Icon]) => (
          <button
            key={title}
            className={page === title ? "active" : ""}
            onClick={() => set(title)}
          >
            <Icon size={18} />
            {title}
          </button>
        ))}
      </aside>
      <div>
        <div className="rowTitle">
          <h2>{page === "账号与权限" ? "用户管理" : page}</h2>
          {page !== "安全中心" && s.rights[2] && (
            <button className="green" onClick={() => open("创建赛事")}>
              ＋ 创建赛事
            </button>
          )}
        </div>
        {page === "环境管理" && (s.rights[6] || s.rights[7]) ? (
          <Monitor canClose={s.rights[6]} />
        ) : page === "安全中心" && s.user === "admin" ? (
          <Security />
        ) : page === "审计日志" && s.rights[4] ? (
          <Audit key={s.user} />
        ) : page === "公共题库" && s.rights[3] ? (
          <Library />
        ) : page === "账号与权限" ? (
          <Users s={s} open={open} />
        ) : (
          <>
            {page === "工作概览" && (
              <div className="numbers">
                {[
                  ["负责赛事", managed.length],
                  ["待发布", managed.filter((x) => x.phase === "草稿").length],
                  ["参赛单位", managed.reduce((n, x) => n + x.count, 0)],
                ].map(([t, n]) => (
                  <div key={t}>
                    <div>
                      <small>{t}</small>
                      <strong>{n}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <h3>{page === "工作概览" ? "近期赛事" : "全部负责赛事"}</h3>
            {managed.slice(0, page === "工作概览" ? 6 : undefined).map((x) => (
              <article key={x.id}>
                <b>{x.phase}</b>
                {x.title}
                <button className="right" onClick={() => go(x.id)}>
                  管理 <ArrowRight size={16} />
                </button>
              </article>
            ))}
            {!managed.length && <article>暂无负责赛事</article>}
          </>
        )}
      </div>
    </div>
  );
}
export function Board({ g }: { g: Game }) {
  const teams = g.ranks.slice(0, 10);
  const [solo, set] = useState("");
  const top = Math.max(1, teams[0]?.[1] || 0);
  const ticks = g.trend.map((row) =>
    Date.parse(row[2].replace(" ", "T") + "Z"),
  );
  const start = g.start ? g.start * 1000 : (ticks[0] || 0) - 60000,
    end = Math.max(start + 60000, (ticks.at(-1) || 0) + 15000);
  const colors = [
    "#009674",
    "#695cda",
    "#de8037",
    "#3094c2",
    "#ba5275",
    "#acc13d",
    "#146259",
    "#627795",
    "#ef504a",
    "#853e95",
  ];
  if (!teams.length) return null;
  return (
    <>
      <div className="podium">
        {teams.slice(0, 3).map(([team, n], i) => (
          <div key={team}>
            <span>
              <Trophy size={19} /> 0{i + 1}
            </span>
            <h3>{team}</h3>
            <strong>{n} pts</strong>
          </div>
        ))}
      </div>
      {ticks.length > 0 && (
        <div className="panel chart">
          <h3>积分趋势</h3>
          <svg viewBox="0 0 820 224" role="img" aria-label="前十名累计积分变化">
            {[0, 0.25, 0.5, 0.75, 1].map((n) => (
              <g key={n}>
                <path stroke="#dfece6" d={`M52 ${192 - n * 172} H800`} />
                <text x="0" y={196 - n * 172}>
                  {Math.round(top * n)}
                </text>
              </g>
            ))}
            {teams.map(([name], i) => {
              let score = 0,
                path = "M52 192";
              g.trend.forEach(([team, n], k) => {
                if (team === name) {
                  score += n;
                  path +=
                    " H" +
                    (52 + (748 * (ticks[k] - start)) / (end - start)) +
                    " V" +
                    (192 - (172 * score) / top);
                }
              });
              return (
                <path
                  key={name}
                  d={path + " H800"}
                  stroke={colors[i]}
                  opacity={solo && solo !== name ? 0.12 : 1}
                  strokeWidth="3"
                  fill="none"
                />
              );
            })}
            {[0, 0.5, 1].map((k) => (
              <text
                key={k}
                x={52 + k * 748}
                y="218"
                textAnchor={k === 1 ? "end" : "start"}
              >
                {new Date(start + k * (end - start)).toLocaleTimeString()}
              </text>
            ))}
          </svg>
          <div className="toolbar">
            {teams.map(([name], i) => (
              <button
                key={name}
                className={solo === name ? "active" : ""}
                onClick={() => set(solo === name ? "" : name)}
              >
                <i style={{ background: colors[i] }} />
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
