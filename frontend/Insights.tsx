import { useState } from "react";
import "./design/insights.css";
import { Activity, AlertTriangle, RefreshCw } from "lucide-react";
import type { Summary } from "./api";
import { useData } from "./Training";
import type { Snapshot } from "./Resources";

type Question = {
  id: number;
  title: string;
  category: string;
  attempts: number;
  learners: number;
  solved: number;
};
type Report = {
  daily: [string, number, number][];
  active: number;
  passed: number;
  questions: Question[];
  unit: string;
  today: string;
  start: string | null;
};
const pct = (x: number, n: number) =>
  n ? Math.round((100 * x) / n) + "%" : "—";
function Metrics({ rows }: { rows: [string, string | number][] }) {
  return (
    <div className="insMetrics">
      {rows.map(([title, value]) => (
        <div key={title}>
          <small>{title}</small>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
function Daily({ report: d }: { report: Report }) {
  const [metric, set] = useState<1 | 2>(1);
  const count = new Map(d.daily.map((row) => [row[0], row[metric]]));
  const end = d.start ? d.today : (d.daily.at(-1)?.[0] ?? d.today);
  const start = d.start ?? d.daily[0]?.[0] ?? end;
  const span = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  // Long competitions can have years between solves. Avoid rendering unbounded day grids.
  const days =
    span > 90
      ? d.daily.map((x) => x[0])
      : Array.from({ length: span }, (_, i) =>
          new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10),
        );
  const peak = Math.max(1, ...count.values());
  const [hover, pick] = useState("");
  const day = hover || end;
  return (
    <div className="insPanel">
      <div className="insHead">
        <h3>参与趋势</h3>
        <div>
          {([1, 2] as const).map((i) => (
            <button key={i} aria-pressed={metric === i} onClick={() => set(i)}>
              {i === 1
                ? "提交次数"
                : "参与" + (d.unit === "人" ? "人数" : "队数")}
            </button>
          ))}
        </div>
      </div>
      <p>
        {day}　{count.get(day) ?? 0} {metric === 1 ? "次" : d.unit}　·　北京时间
        {span > 90 ? "，仅显示有提交的日期" : ""}
      </p>
      <div className="insBars">
        {days.map((x) => (
          <button
            key={x}
            aria-label={x + " · " + (count.get(x) ?? 0)}
            onFocus={() => pick(x)}
            onClick={() => pick(x)}
            onMouseEnter={() => pick(x)}
            data-current={x === day}
          >
            <i
              style={{
                height: ((count.get(x) ?? 0) * 100) / peak + "%",
              }}
            />
          </button>
        ))}
      </div>
      <div className="insEnds">
        <small>{start}</small>
        <small>{end}</small>
      </div>
    </div>
  );
}
export function Teaching({ events }: { events: Summary[] }) {
  const [days, period] = useState(30),
    [event, select] = useState(0);
  const path = "admin/teaching?event=" + event + "&days=" + days;
  return (
    <div className="insights">
      <div className="insHead">
        <select
          aria-label="分析范围"
          value={event}
          onChange={(e) => select(+e.target.value)}
        >
          <option value={0}>日常练习 · 在架版本</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title} · 正式成绩
            </option>
          ))}
        </select>
        {!event && (
          <div>
            {[7, 30, 90].map((n) => (
              <button
                key={n}
                aria-pressed={days === n}
                onClick={() => period(n)}
              >
                近 {n} 天
              </button>
            ))}
          </div>
        )}
      </div>
      <Results key={path} path={path} />
    </div>
  );
}
function Results({ path }: { path: string }) {
  const { data: d, error, reload } = useData<Report>(path);
  const [category, choose] = useState(""),
    [stuck, focus] = useState(false);
  if (!d)
    return (
      <p role="status">
        {error || "正在汇总提交…"}
        {error && <button onClick={reload}>重试</button>}
      </p>
    );
  const all = d.questions;
  const list = all
    .filter(
      (x) =>
        (!category || category === x.category) &&
        (!stuck || x.learners > x.solved),
    )
    .sort(
      (a, b) =>
        b.learners - b.solved - (a.learners - a.solved) ||
        b.attempts - a.attempts,
    );
  return (
    <>
      <Metrics
        rows={[
          ["参与" + (d.unit === "人" ? "人数" : "队数"), d.active],
          ["至少解出一题", d.passed + " " + d.unit],
          ["提交次数", all.reduce((n, q) => n + q.attempts, 0)],
          [
            "有提交的题目",
            all.filter((q) => q.attempts).length + " / " + all.length,
          ],
        ]}
      />
      <Daily report={d} />
      <div className="insPanel">
        <div className="insHead">
          <h3>逐题分析</h3>
          <div>
            <select
              value={category}
              aria-label="分析方向"
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">全部方向</option>
              {[...new Set(all.map((x) => x.category))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button aria-pressed={stuck} onClick={() => focus(!stuck)}>
              仅看有未通过者
            </button>
            <button onClick={reload}>
              <RefreshCw size={14} />
              刷新
            </button>
          </div>
        </div>
        <p>
          按尝试后仍未通过的{d.unit === "队" ? "队伍数" : "人数"}
          降序排列。通过率按所选范围内的通过{d.unit === "队" ? "队数" : "人数"}
          除以尝试{d.unit === "队" ? "队数" : "人数"}计算，重复提交只计一次。
        </p>
        <div className="insTable">
          <table>
            <thead>
              <tr>
                {[
                  "题目",
                  "方向",
                  "提交次数",
                  "尝试",
                  "通过",
                  "未通过",
                  "通过率",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((q) => (
                <tr key={q.id}>
                  <td>{q.title}</td>
                  <td>{q.category}</td>
                  <td>{q.attempts}</td>
                  <td>{q.learners}</td>
                  <td>{q.solved}</td>
                  <td>
                    <b>{q.learners - q.solved}</b>
                  </td>
                  <td>
                    {q.learners > 0 && (
                      <progress max={q.learners} value={q.solved} />
                    )}{" "}
                    {pct(q.solved, q.learners)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.length && <p>当前条件下暂无题目</p>}
      </div>
    </>
  );
}

const names = {
  cpu: "CPU",
  memory: "内存",
  disk: "数据盘",
  active: "采样实例数",
};
type Metric = keyof typeof names;
function stamp(minute: number) {
  return new Date(minute * 60000).toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  });
}
export function Monitor({ d, failed }: { d: Snapshot; failed: boolean }) {
  const [key, metric] = useState<Metric>("memory"),
    [windowSize, period] = useState(60);
  const [position, inspect] = useState<number | null>(null);
  const end = Math.floor(d.now / 60),
    start = end - windowSize + 1;
  const points = d.history.filter(
    (x) => x.minute >= start && x.minute <= end && x[key] != null,
  );
  const max = points.reduce((n, v) => Math.max(n, v[key]!), 0);
  const cap = key === "active" ? Math.max(1, d.limit, max) : 100;
  const unit = key === "active" ? " 个" : "%";
  const x = (minute: number) => 6 + (988 * (minute - start)) / (windowSize - 1);
  const y = (value: number) => 154 - (148 * value) / cap;
  const path = points
    .map(
      (p, i) =>
        (points[i - 1]?.minute === p.minute - 1 ? "L" : "M") +
        x(p.minute) +
        "," +
        y(p[key]!),
    )
    .join(" ");
  const target =
    position === null
      ? points.at(-1)?.minute
      : Math.round(start + position * (windowSize - 1));
  const sample = points.find((p) => p.minute === target);
  const queue = d.rows.filter((r) => r.status === "queued");
  const stale = failed || !d.online || !d.at || d.now - d.at > 40;
  const alerts = stale
    ? [
        failed
          ? "读取失败，当前显示上次快照"
          : !d.online
            ? "Worker 离线，无法分配新环境"
            : "尚无近期主机采样",
      ]
    : (["cpu", "memory", "disk"] as const)
        .filter((k) => (d.stats[k] ?? 0) >= 85)
        .map(
          (k) =>
            names[k] +
            (k === "cpu" ? " " : "") +
            "使用率达到 " +
            d.stats[k] +
            "%",
        );
  if (queue.length)
    alerts.push(
      queue.length +
        " 个申请等待分配，最早已等 " +
        Math.max(
          0,
          Math.floor((d.now - Math.min(...queue.map((q) => q.created))) / 60),
        ) +
        " 分钟",
    );
  return (
    <div className="insights">
      <div
        className={"insHealth" + (alerts.length ? " concern" : "")}
        role="status"
      >
        {alerts.length ? <AlertTriangle size={18} /> : <Activity size={18} />}
        <span>
          {alerts.join(" · ") || "调度在线，当前没有排队或高负载提醒"}
        </span>
      </div>
      <div className="insPanel">
        <div className="insHead">
          <h3>资源趋势</h3>
          <div>
            {[60, 360, 1440].map((v) => (
              <button
                key={v}
                onClick={() => {
                  period(v);
                  inspect(null);
                }}
                aria-pressed={windowSize === v}
              >
                {v / 60} 小时
              </button>
            ))}
          </div>
        </div>
        <div className="insMetrics">
          {(Object.keys(names) as Metric[]).map((k) => {
            const value =
              k === "active" ? d.history.at(-1)?.active : d.stats[k];
            return (
              <button
                key={k}
                aria-pressed={key === k}
                onClick={() => metric(k)}
              >
                <small>{names[k]}</small>
                <strong>
                  {value == null || stale
                    ? "—"
                    : value + (k === "active" ? " / " + d.limit : "%")}
                </strong>
              </button>
            );
          })}
        </div>
        {points.length ? (
          <>
            <p>
              {target != null && stamp(target)} ·{" "}
              {sample ? sample[key] + unit : "缺少采样"}　峰值 {max}
              {unit}　均值{" "}
              {(
                points.reduce((sum, v) => sum + v[key]!, 0) / points.length
              ).toFixed(1)}
              {unit}　采样 {points.length}/{windowSize}
            </p>
            <svg
              className="insChart"
              role="img"
              aria-label={names[key] + "趋势"}
              viewBox="0 0 1000 160"
              preserveAspectRatio="none"
              onMouseLeave={() => inspect(null)}
              onPointerMove={(e) => {
                const b = e.currentTarget.getBoundingClientRect();
                inspect(
                  Math.max(
                    0,
                    Math.min(
                      1,
                      (((e.clientX - b.left) * 1000) / b.width - 6) / 988,
                    ),
                  ),
                );
              }}
            >
              {[6, 43, 80, 117, 154].map((t) => (
                <path key={t} d={"M0 " + t + "H1000"} stroke="var(--line)" />
              ))}
              <path
                d={path}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2.5"
                vectorEffect="non-scaling-stroke"
              />
              {points.map(
                (p, i) =>
                  points[i - 1]?.minute !== p.minute - 1 &&
                  points[i + 1]?.minute !== p.minute + 1 && (
                    <circle
                      key={p.minute}
                      cx={x(p.minute)}
                      cy={y(p[key]!)}
                      r={3}
                      fill="var(--accent)"
                    />
                  ),
              )}
              {sample && (
                <circle
                  cx={x(sample.minute)}
                  cy={y(sample[key]!)}
                  r={5}
                  fill="var(--blue)"
                />
              )}
            </svg>
            <div className="insEnds">
              <small>{stamp(start)}</small>
              <small>{stamp(end)}</small>
            </div>
          </>
        ) : (
          <p>该时段暂无采样，请检查 Worker 状态或切换时间范围。</p>
        )}
        <small>
          按分钟记录，断线处为缺失样本。CPU、内存或数据盘使用率达到 85% 时提示。
        </small>
      </div>
    </div>
  );
}
