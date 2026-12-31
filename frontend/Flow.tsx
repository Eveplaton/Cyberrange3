import { useEffect, useState } from "react";
import type { Game, Open } from "./api";
export const phases: Record<string, string> = {
  报名中: "发布并开放报名",
  比赛中: "立即开赛",
  封榜中: "冻结公开榜",
  已结束: "结束并结算",
  复现中: "开放赛后复现",
};
export const effects: Record<string, string> = {
  报名中: "大厅将公开赛事，选手可以按赛制报名。开赛前题目保密。",
  比赛中: "题目将向通过审核的参赛者开放，题面和分值随即锁定。",
  封榜中: "继续接收答案，公开排名冻结，停止新队报名。",
  已结束: "立即停止计分并公布最终排名，后续练习不会改变成绩。",
  复现中: "参赛者可以练习未完成的题目。成绩保持不变。",
};
export function date(t: number | null) {
  return t
    ? new Date(t * 1000).toLocaleString("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "手动控制";
}
function local(t?: number | null) {
  if (!t) return "";
  const d = new Date(t * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function Schedule({ g }: { g?: Game }) {
  return (
    <details open={!!g?.start}>
      <summary>自动赛程 · 留空则由裁判手动控制</summary>
      <p>按本机时区填写。定时赛须在开赛前发布。</p>
      {(["start", "freeze", "finish"] as const).map((k, i) => (
        <label key={k}>
          {["开赛", "封榜（可选）", "结束"][i]}
          <input type="datetime-local" name={k} defaultValue={local(g?.[k])} />
        </label>
      ))}
    </details>
  );
}
export function Timer({ g }: { g: Game }) {
  const [now, set] = useState(g.now);
  useEffect(() => {
    set(g.now);
    const t = setInterval(() => set((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, [g.now]);
  const before = ["报名中", "草稿"].includes(g.phase);
  const at = before ? g.start : g.finish;
  if (!at || ["已结束", "复现中"].includes(g.phase)) return null;
  const n = Math.max(0, at - (g.pausedAt || now));
  return (
    <div className="clock">
      {before ? "距开赛" : "距结束"}　
      {[Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
        .map((x) => String(x).padStart(2, "0"))
        .join(":")}
    </div>
  );
}
export function Controls({ g, open }: { g: Game; open: Open }) {
  const ready = g.tasks.length > 0;
  return (
    <div className="panel">
      <div className="toolbar">
        <h2>办赛进度</h2>
        <button className="right" onClick={() => open("编辑赛事")}>
          编辑赛事
        </button>
        <button onClick={() => open("发布公告")}>发布公告</button>
      </div>
      <div className="steps">
        {["草稿", "报名中", "比赛中", "封榜中", "已结束", "复现中"].map(
          (x, i) => (
            <div key={x} className={g.phase === x ? "here" : ""}>
              0{i + 1}　{x}
            </div>
          ),
        )}
      </div>
      <div className="toolbar">
        <p>
          {!ready
            ? "添加至少一道题目后即可发布。"
            : g.tasks.length +
              " 道题 · " +
              g.tasks.reduce((n, t) => n + t[2], 0) +
              " 分 · " +
              g.roster.length +
              " 人报名"}
        </p>
        {g.options.map((v) => (
          <button
            key={v}
            className={v === "已结束" ? "danger" : "green"}
            disabled={!ready || !!g.pausedAt}
            onClick={() => open("切换阶段", v)}
          >
            {phases[v]}
          </button>
        ))}
        {!g.options.length &&
          g.start &&
          !g.hold &&
          !g.pausedAt &&
          g.phase !== "复现中" && <small>按赛程自动切换</small>}
      </div>
    </div>
  );
}
export function exportRanks(g: Game) {
  const csv = [
    g.rule.mode === "solo" ? "排名,选手,分数" : "排名,队伍,分数",
    ...g.ranks.map(([team, n], i) =>
      [i + 1, team.startsWith("-") ? "'" + team : team, n].join(","),
    ),
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.download = g.title + "-成绩.csv";
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
