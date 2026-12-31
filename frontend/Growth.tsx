import { useState } from "react";
import {
  ArrowRight,
  Check,
  CalendarDays,
  Focus,
  Route,
  Star,
  Flame,
  Trophy,
} from "lucide-react";
import { useData } from "./Training";
import "./design/growth.css";

type Task = {
  id: number;
  title: string;
  category: string;
  difficulty: string;
  passed: number | null;
  last: number | null;
  saved: boolean;
};
import { Suggested } from "./Coach";
type Profile = {
  recommendations?: { id: number; reason: string }[];
  tasks: Task[];
  activity: [string, number][];
  streak: number;
};
type Axis = { name: string; done: number; total: number };
const stages = ["入门", "简单", "中等", "困难", "未分级"];
const level = (n: number) =>
  n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4;
function Calendar({ activity }: { activity: Profile["activity"] }) {
  const [selected, pick] = useState("");
  const [date, num] =
    activity.find(([day]) => day === selected) ?? activity[activity.length - 1];
  const first = (new Date(activity[0][0]).getUTCDay() + 6) % 7;
  const cols = Math.ceil((activity.length + first) / 7);
  const active = activity.filter(([, v]) => v).length;
  return (
    <div className="growPanel">
      <h2>
        <CalendarDays />
        练习热力图
      </h2>
      <p>
        近 112 天活跃 {active} 天，累计提交{" "}
        {activity.reduce((s, [, n]) => s + n, 0)} 次
      </p>
      <div
        className="growCalendar"
        style={{
          gridTemplateColumns: "20px repeat(" + cols + ", minmax(0,1fr))",
        }}
      >
        {["一", "二", "三", "四", "五", "六", "日"].map((w, i) => (
          <small key={w} style={{ gridArea: i + 2 + " / 1" }}>
            {i % 2 ? "" : w}
          </small>
        ))}
        {activity.map(([day, count], i) => {
          const d = first + i,
            col = 2 + Math.floor(d / 7),
            label = day + " · " + count + " 次提交";
          return (
            <div key={day} style={{ display: "contents" }}>
              {day.endsWith("-01") && col < cols + 1 && (
                <small style={{ gridArea: "1 / " + col }}>
                  {Number(day.slice(5, 7))}月
                </small>
              )}
              <button
                type="button"
                aria-label={label}
                title={label}
                style={{ gridArea: 2 + (d % 7) + " / " + col }}
                data-heat={level(count)}
                aria-pressed={day === date}
                tabIndex={day === date ? 0 : -1}
                onKeyDown={(event) => {
                  const delta: Record<string, number> = {
                    ArrowLeft: -7,
                    ArrowRight: 7,
                    ArrowUp: -1,
                    ArrowDown: 1,
                    Home: -i,
                    End: activity.length - 1 - i,
                  };
                  if (!Object.hasOwn(delta, event.key)) return;
                  event.preventDefault();
                  event.currentTarget
                    .closest(".growCalendar")
                    ?.querySelectorAll("button")
                    [i + delta[event.key]]?.focus();
                }}
                onFocus={() => pick(day)}
                onClick={() => pick(day)}
                onMouseEnter={(e) => {
                  if (
                    !e.currentTarget
                      .closest(".growCalendar")
                      ?.matches(":focus-within")
                  )
                    pick(day);
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="growLegend">
        <small aria-live="polite">
          {date} · {num} 次提交
        </small>
        <small>
          少
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} data-heat={i} />
          ))}
          多
        </small>
      </div>
      <small>按北京时间统计，含未通过和已下架题目的提交。</small>
    </div>
  );
}
function Radar({ axes }: { axes: Axis[] }) {
  const pt = (i: number, scale: number) => {
    const a = (2 * Math.PI * i) / axes.length;
    return [120 + 80 * scale * Math.sin(a), 120 - 80 * scale * Math.cos(a)];
  };
  const shape = (scale: number | null) =>
    axes.map((x, i) => pt(i, scale ?? x.done / x.total).join(",")).join(" ");
  return (
    <svg viewBox="0 0 240 240" aria-label="各方向完成率雷达图" role="img">
      {[1, 0.75, 0.5, 0.25].map((n) => (
        <polygon
          key={n}
          points={shape(n)}
          fill="var(--tint)"
          fillOpacity=".3"
          stroke="var(--line)"
        />
      ))}
      {axes.map((x, i) => (
        <line
          key={x.name}
          x1="120"
          y1="120"
          x2={pt(i, 1)[0]}
          y2={pt(i, 1)[1]}
          stroke="var(--line)"
        />
      ))}
      <polygon
        points={shape(null)}
        fill="var(--accent)"
        fillOpacity=".2"
        stroke="var(--accent)"
        strokeWidth="2"
      />
      {axes.map((x, i) => (
        <g key={x.name}>
          <circle
            cx={pt(i, x.done / x.total)[0]}
            cy={pt(i, x.done / x.total)[1]}
            r="4"
            fill="var(--accent)"
          />
          <text
            x={pt(i, 1.25)[0]}
            y={pt(i, 1.25)[1]}
            dominantBaseline="middle"
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="13"
          >
            {String(i + 1).padStart(2, "0")}
          </text>
        </g>
      ))}
    </svg>
  );
}
export function Growth({ user, events }: { user: string; events: number }) {
  const { data, error, reload } = useData<Profile>("growth");
  const key = "growth." + user;
  const [category, choose] = useState(() => localStorage.getItem(key) || "");
  const [saved, filter] = useState(false);
  const [offset, page] = useState(0);
  if (!data)
    return (
      <div role="status">
        {error || "正在读取练习记录…"}
        {error && <button onClick={reload}>重试</button>}
      </div>
    );
  const { tasks, activity, streak } = data;
  const groups = new Map<string, Axis>();
  for (const q of tasks) {
    const a = groups.get(q.category) ?? { name: q.category, done: 0, total: 0 };
    a.total++;
    if (q.passed) a.done++;
    groups.set(q.category, a);
  }
  const axes = [...groups.values()].sort(
    (a, b) => b.total - a.total || a.name.localeCompare(b.name, "zh-CN"),
  );
  const current = groups.has(category) ? category : "";
  const route = tasks
    .map((q) =>
      stages.includes(q.difficulty) ? q : { ...q, difficulty: "未分级" },
    )
    .filter((q) => (!current || current === q.category) && (!saved || q.saved))
    .sort(
      (a, b) =>
        stages.indexOf(a.difficulty) - stages.indexOf(b.difficulty) ||
        a.id - b.id,
    );
  const next = route.find((q) => !q.passed);
  const done = route.filter((q) => q.passed).length;
  function change(value: string) {
    choose(value);
    localStorage.setItem(key, value);
    filter(false);
  }
  const visible = axes.slice(offset, offset + 6);
  return (
    <div className="growth">
      <div className="growHead">
        <div>
          <h1>个人中心</h1>
          <p>{user} · 学习与成长</p>
        </div>
        <a href="#/practice" className="btn">
          浏览题库 <ArrowRight />
        </a>
      </div>
      <div className="growStats">
        {(
          [
            [
              Check,
              "已完成",
              tasks.filter((q) => q.passed).length + " / " + tasks.length,
              "tint",
            ],
            [Flame, "连续练习", streak + " 天", "warm"],
            [Star, "已收藏", tasks.filter((q) => q.saved).length, "violet"],
            [Trophy, "已通过报名", events + " 场", "bluebg"],
          ] as const
        ).map(([Icon, label, val, tone]) => (
          <div key={label}>
            <i style={{ background: "var(--" + tone + ")" }}>
              <Icon />
            </i>
            <div>
              <small>{label}</small>
              <strong>{val}</strong>
            </div>
          </div>
        ))}
      </div>
      <Suggested tasks={tasks} items={data.recommendations ?? []} />
      <div className="growGrid">
        <Calendar activity={activity} />
        <div className="growPanel">
          <h2>
            <Focus />
            能力雷达
          </h2>
          <p>按各方向当前版本的完成率计算，点击方向查看路线。</p>
          {axes.length === 0 ? (
            <p>题目上架后，这里会显示方向进度。</p>
          ) : (
            <>
              <div className="growRadar">
                {visible.length >= 3 && <Radar axes={visible} />}
                <div>
                  {visible.map((a, i) => (
                    <button
                      key={a.name}
                      aria-pressed={current === a.name}
                      onClick={() => {
                        change(a.name);
                        document
                          .getElementById("learning")
                          ?.scrollIntoView({ block: "nearest" });
                      }}
                    >
                      <small>{String(i + 1).padStart(2, "0")}</small>
                      <b>{a.name}</b>
                      <span>
                        {a.done}/{a.total}
                      </span>
                      <strong>{Math.round((a.done * 100) / a.total)}%</strong>
                    </button>
                  ))}
                </div>
              </div>
              {visible.length < 3 && (
                <small>当前不足三个方向，以实际完成率展示。</small>
              )}
              {axes.length > 6 && (
                <button
                  className="btn"
                  onClick={() =>
                    page(offset + 6 >= axes.length ? 0 : offset + 6)
                  }
                >
                  切换方向组
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <div className="growPanel" id="learning">
        <div className="growHead">
          <h2>
            <Route />
            学习路线
          </h2>
          <div className="growFilters">
            <select
              aria-label="路线方向"
              value={current}
              onChange={(e) => change(e.target.value)}
            >
              <option value="">全部方向</option>
              {axes.map((a) => (
                <option key={a.name}>{a.name}</option>
              ))}
            </select>
            <button
              className="btn"
              aria-pressed={saved}
              onClick={() => filter(!saved)}
            >
              <Star />
              只看收藏
            </button>
          </div>
        </div>
        <div className="growNext">
          <div>
            <small>
              路线进度 {done} / {route.length}
            </small>
            <h3>
              {next
                ? "下一题 · " + next.title
                : route.length
                  ? "本路线已完成"
                  : saved
                    ? "此方向还没有收藏"
                    : "暂无可练习的题目"}
            </h3>
          </div>
          <a
            className="btn primary"
            href={next ? "#/practice/" + next.id : "#/practice"}
          >
            {next ? (next.last ? "继续练习" : "开始练习") : "前往题库"}
            <ArrowRight />
          </a>
        </div>
        {stages.map((stage) => {
          const items = route.filter((q) => q.difficulty === stage);
          return (
            items.length > 0 && (
              <details key={stage} open={stage === next?.difficulty || !next}>
                <summary>
                  {stage}　{items.filter((q) => q.passed).length} /{" "}
                  {items.length}
                </summary>
                {items.map((q) => (
                  <a
                    className="growTask"
                    key={q.id}
                    href={"#/practice/" + q.id}
                  >
                    <span className="category" data-category={q.category}>
                      {q.category}
                    </span>
                    <b>{q.title}</b>
                    <small>
                      {q.passed ? "已完成" : q.last ? "进行中" : "未开始"}
                    </small>
                    <ArrowRight />
                  </a>
                ))}
              </details>
            )
          );
        })}
      </div>
    </div>
  );
}
