import { Importer, Recycle, EventRow } from "./Management";
import { Teaching } from "./Insights";
import { Resources } from "./Resources";
import { Brand } from "./components/navigation/Brand";
import { Modal, Pager, Pick, Find } from "./components/ui";
import { PanelLeft, ChevronDown, ChevronRight, RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { Models } from "./Models";
import { BrainCircuit } from "lucide-react";
import { Security } from "./Security";
import { Audit } from "./Audit";
import { ScrollText } from "lucide-react";
import { Library } from "./Library";
import { BookOpen } from "lucide-react";
import { useState } from "react";
import {
  Layers,
  Box,
  Network,
  Trash2,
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

import { Users } from "./Users";
import type { Summary, Access, Open, Game } from "./api";
import { date } from "./Flow";
type Props = {
  s: Access;
  list: Summary[];
  go: (id: number) => void;
  open: Open;
};
export function Desk({
  s,
  list,
  go,
  open,
  actions,
  refresh,
}: Props & { actions: ReactNode; refresh: () => Promise<void> }) {
  const [page, set] = useState("赛事列表"),
    [drawer, show] = useState(false),
    [small, fold] = useState(() => sessionStorage.getItem("cr.fold") === "1"),
    [closed, collapse] = useState<string[]>(
      () =>
        sessionStorage.getItem("cr.closed")?.split("|").filter(Boolean) || [],
    );
  const [query, search] = useState(""),
    [status, select] = useState(""),
    [index, to] = useState(0);
  function reset() {
    search("");
    select("");
    to(0);
  }
  const r = s.rights,
    monitor = r[6] || r[7],
    res = monitor || r[12] || r[13];
  const groups: [string, [string, boolean, typeof Activity][]][] = [
    [
      "赛事管理",
      [
        ["赛事列表", true, Flag],
        ["报名与审核", true, UsersRound],
      ],
    ],
    [
      "题库管理",
      [
        ["公共题库", r[3], BookOpen],
        ["批量导入", r[3] && r[8], ArrowUpRight],
        ["练习发布", r[3] && r[5], CalendarDays],
        ["教学分析", r[14], Activity],
      ],
    ],
    [
      "Docker 资源",
      [
        ["资源概览", res, Activity],
        ["资源监控", r[7], LayoutDashboard],
        ["镜像管理", r[7] || r[12], Layers],
        ["容器管理", monitor, Box],
        ["网络拓扑", r[13], Network],
      ],
    ],
    [
      "系统管理",
      [
        ["账号与权限", r[0] || r[1], UsersRound],
        ["AI 模型", s.user === "admin", BrainCircuit],
        ["安全中心", s.user === "admin", Shield],
        ["审计日志", r[4], ScrollText],
        ["回收站", r[11], Trash2],
      ],
    ],
  ];
  const managed = list.filter((x) => x.judge);
  const filtered = managed.filter(
    (c) =>
      (!status || status === c.phase) &&
      c.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const p = Math.min(index, Math.max(0, Math.ceil(filtered.length / 10) - 1));
  const overview = page === "工作概览";
  const nav = (mobile: boolean) =>
    [["", [["工作概览", true, LayoutDashboard]]], ...groups].map((entry) => {
      const [group, options] = entry as (typeof groups)[number];
      const tabs = options.filter((x) => x[1]);
      if (!tabs.length) return null;
      const shut = closed.includes(group);
      return (
        <div className="navgroup" key={group}>
          {group && (
            <button
              className="between"
              aria-expanded={!shut}
              onClick={() => {
                const next = shut
                  ? closed.filter((x) => x !== group)
                  : closed.concat(group);
                collapse(next);
                sessionStorage.setItem("cr.closed", next.join("|"));
              }}
            >
              {group}
              {shut ? <ChevronRight /> : <ChevronDown />}
            </button>
          )}
          {(!shut || (small && !mobile)) &&
            tabs.map(([label, , Icon]) => (
              <button
                key={label}
                className="row"
                aria-label={label}
                title={label}
                aria-current={page === label ? "page" : undefined}
                onClick={() => {
                  set(label);
                  show(false);
                  reset();
                }}
              >
                <Icon />
                <span>{label}</span>
              </button>
            ))}
        </div>
      );
    });
  return (
    <div className={"admin desk" + (small ? " fold" : "")}>
      <aside>
        <Brand />
        {nav(false)}
      </aside>
      {drawer && (
        <Modal title="管理导航" drawer close={() => show(false)}>
          {nav(true)}
        </Modal>
      )}
      <div className="work">
        <header>
          <div className="row">
            <button
              aria-label="切换侧栏"
              className="icon"
              onClick={() => {
                if (matchMedia("(max-width:900px)").matches) return show(true);
                fold(!small);
                sessionStorage.setItem("cr.fold", small ? "0" : "1");
              }}
            >
              <PanelLeft />
            </button>
            <small className="crumb">
              {groups.find(([, links]) =>
                links.some(([x]) => x === page),
              )?.[0] || "管理工作台"}
              　/
            </small>
            <b>{page}</b>
            <button className="link push" onClick={() => go(0)}>
              返回前台
            </button>
            {actions}
          </div>
        </header>
        <main>
          <div className="title between">
            <h1>{page === "账号与权限" ? "用户管理" : page}</h1>
            {["工作概览", "赛事列表"].includes(page) && s.rights[2] && (
              <button className="btn primary" onClick={() => open("创建赛事")}>
                ＋ 创建赛事
              </button>
            )}
          </div>
          {page === "AI 模型" && s.user === "admin" ? (
            <Models />
          ) : page === "教学分析" && r[14] ? (
            <Teaching
              events={managed.filter((e) =>
                ["已结束", "复现中"].includes(e.phase),
              )}
            />
          ) : page === "批量导入" && r[8] ? (
            <Importer done={() => set("公共题库")} />
          ) : page === "回收站" && r[11] ? (
            <Recycle />
          ) : page === "练习发布" && r[5] ? (
            <Library key="release" practice />
          ) : [
              "资源概览",
              "资源监控",
              "镜像管理",
              "容器管理",
              "网络拓扑",
            ].includes(page) && res ? (
            <Resources key={page} s={s} page={page} />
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
                    [
                      "待发布",
                      managed.filter((x) => x.phase === "草稿").length,
                    ],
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
              {page === "工作概览" && res && <Resources s={s} page={page} />}
              {overview ? (
                <h3>近期赛事</h3>
              ) : (
                <div className="controls">
                  <Find
                    hint="搜索赛事"
                    value={query}
                    change={(q) => {
                      search(q);
                      to(0);
                    }}
                  />
                  <Pick
                    name="状态"
                    value={status}
                    change={(s) => {
                      select(s);
                      to(0);
                    }}
                    items={[...new Set(managed.map((x) => x.phase))]}
                  />
                  <button className="btn" onClick={() => void refresh()}>
                    <RotateCw />
                    刷新
                  </button>
                </div>
              )}
              <div className="surface table">
                <div className="arow head">
                  {["赛事名称", "状态", "赛制", "报名", "开赛日期", "操作"].map(
                    (x) => (
                      <span key={x}>{x}</span>
                    ),
                  )}
                </div>
                {filtered
                  .slice(p * 10, p * 10 + (overview ? 6 : 10))
                  .map((x) => (
                    <EventRow
                      key={x.id}
                      x={x}
                      s={s}
                      go={go}
                      review={page === "报名与审核"}
                    />
                  ))}
                {!filtered.length && <p className="pad">暂无符合条件的赛事</p>}
              </div>
              {!overview && (
                <Pager total={filtered.length} size={10} page={p} go={to} />
              )}
            </>
          )}
        </main>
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
