import { useState, useEffect, useRef, useMemo } from "react";
import {
  Maximize,
  Minimize,
  Trophy,
  Flag,
  Activity,
  Play,
  Pause,
  Search,
} from "lucide-react";
import type { Game } from "./api";
import "./design/screen.css";
import { Timer } from "./Flow";

const moment = (s: string) => Date.parse(s.replace(" ", "T") + "Z");
const clock = (t: number) =>
  new Date(t).toLocaleTimeString("zh-CN", { hour12: false });
function ScoreLines({
  trend,
  leaders,
}: {
  trend: Game["trend"];
  leaders: { name: string; points: number }[];
}) {
  const [focus, set] = useState("");
  const colors = ["var(--accent)", "var(--purple)", "var(--warn)"];
  const first = moment(trend[0][2]) - 1000,
    last = moment(trend.at(-1)![2]) + 1000;
  const top = Math.max(1, leaders[0]?.points || 0);
  const highlight = leaders.some((t) => t.name === focus) ? focus : "";
  return (
    <div className="msPane msLines">
      <div className="msTitle">
        领先者积分走势
        {leaders.map((r, i) => (
          <button
            key={r.name}
            aria-pressed={highlight === r.name}
            onClick={() => set(highlight === r.name ? "" : r.name)}
          >
            <i style={{ background: colors[i] }} />
            {r.name} · {r.points}
          </button>
        ))}
      </div>
      <div className="msPlot">
        <small>{top} pts</small>
        <svg
          viewBox="0 0 900 104"
          preserveAspectRatio="none"
          role="img"
          aria-label="当前前三名按得分时间累计的积分"
        >
          {[5, 52, 99].map((y) => (
            <path key={y} d={"M0 " + y + "H900"} stroke="var(--line)" />
          ))}
          {leaders.map(({ name }, index) => {
            let score = 0,
              line = "M0 99";
            for (const [owner, points, at] of trend)
              if (owner === name) {
                score += points;
                line +=
                  "H" +
                  (900 * (moment(at) - first)) / (last - first) +
                  "V" +
                  (99 - (94 * score) / top);
              }
            return (
              <path
                key={name}
                d={line + "H900"}
                fill="none"
                stroke={colors[index]}
                opacity={!highlight || highlight === name ? 1 : 0.12}
                strokeWidth="2.5"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>
      </div>
      <div className="insEnds">
        <small>{clock(first)}</small>
        <small>{clock(last)}</small>
      </div>
    </div>
  );
}

function snapshot(g: Game, n: number) {
  const teams = new Map(
    g.ranks.map(([name]) => [name, { name, points: 0, count: 0, last: 0 }]),
  );
  const tasks = new Map(
    g.tasks.map(([category, title, , , , id]) => [
      id,
      { id, title, category, count: 0, first: "" },
    ]),
  );
  const log = [];
  for (let i = 0; i < n; i++) {
    const [name, points, time] = g.trend[i];
    const team = teams.get(name),
      task = tasks.get(g.trendTasks![i]);
    if (!team || !task) continue;
    team.points += points;
    team.count++;
    team.last = i + 1;
    if (!task.count) task.first = name;
    task.count++;
    log.push({
      name,
      points,
      title: task.title,
      first: task.count === 1,
      time: new Date(time.replace(" ", "T") + "Z").toLocaleTimeString("zh-CN", {
        hour12: false,
      }),
    });
  }
  const ranks = [...teams.values()].sort(
    (a, b) =>
      b.points - a.points ||
      a.last - b.last ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
  return { ranks, tasks: [...tasks.values()], log: log.reverse() };
}

export function MatchScreen({ g, connected }: { g: Game; connected: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [speed, pace] = useState("1");
  const [full, setFull] = useState(false),
    [error, report] = useState(""),
    [search, query] = useState(""),
    [first, onlyFirst] = useState(false);
  const [cursor, seek] = useState<number | null>(null),
    [playing, play] = useState(false);
  const ended = ["已结束", "复现中"].includes(g.phase);
  const total = g.trend.length,
    n = ended && cursor !== null ? Math.min(total, cursor) : total;
  const { ranks, tasks, log } = useMemo(() => snapshot(g, n), [g, n]);
  const visible = log.filter((x) => !first || x.first);
  const label = g.rule.mode === "solo" ? "选手" : "队伍";
  useEffect(() => {
    function change() {
      setFull(document.fullscreenElement === root.current);
    }
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useEffect(() => {
    if (!playing) return;
    if (n >= total) {
      play(false);
      return;
    }
    const delay =
      speed === "time"
        ? n
          ? Math.max(
              200,
              Math.min(
                5000,
                (moment(g.trend[n][2]) - moment(g.trend[n - 1][2])) / 60,
              ),
            )
          : 300
        : 900 / Number(speed);
    const timer = setTimeout(() => seek(n + 1), delay);
    return () => clearTimeout(timer);
  }, [playing, n, total, speed, g.id]);
  async function toggle() {
    report("");
    try {
      if (full) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch {
      report("当前浏览器无法全屏，可继续在页面中查看。");
    }
  }
  return (
    <div className="matchScreen" ref={root}>
      <div className="msHero">
        <div>
          <small>
            <Activity size={16} />{" "}
            {ended
              ? "赛后复盘"
              : g.phase === "封榜中"
                ? "公开榜已冻结"
                : connected
                  ? "实时同步"
                  : "定时刷新"}{" "}
            {g.pausedAt ? " · 已暂停" : ""}
          </small>
          <h2>{g.title}</h2>
          {!ended && <Timer g={g} />}
        </div>
        <div className="msTotals">
          {[
            [label, ranks.length],
            ["有效解题", log.length],
            [
              "已攻克题目",
              tasks.filter((t) => t.count).length + " / " + tasks.length,
            ],
          ].map(([key, val]) => (
            <div key={key}>
              <small>{key}</small>
              <strong>{val}</strong>
            </div>
          ))}
        </div>
        <button type="button" onClick={toggle}>
          {full ? <Minimize size={16} /> : <Maximize size={16} />}
          {full ? "退出全屏" : "全屏展示"}
        </button>
      </div>
      {error && <p role="status">{error}</p>}
      {!ended && g.notices.length > 0 && (
        <div className="msNotice">
          <b>最新公告</b>
          <span>{g.notices[0][0]}</span>
        </div>
      )}
      {ended && total > 0 && (
        <div className="msReplay">
          <button
            type="button"
            onClick={() => {
              if (n === total) seek(0);
              play(!playing);
            }}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
            {playing ? "暂停回放" : "播放回放"}
          </button>
          <select
            aria-label="回放速度"
            value={speed}
            onChange={(e) => pace(e.target.value)}
          >
            <option value="1">逐条 1×</option>
            <option value="2">逐条 2×</option>
            <option value="4">逐条 4×</option>
            <option value="time">按时间压缩</option>
          </select>
          <input
            aria-label="回放进度"
            type="range"
            min={0}
            max={total}
            value={n}
            onChange={(e) => {
              play(false);
              seek(+e.target.value);
            }}
          />
          <span>
            第 {n} / {total} 次得分
          </span>
          <button
            type="button"
            onClick={() => {
              play(false);
              seek(null);
            }}
          >
            最终结果
          </button>
        </div>
      )}
      {n > 0 && (
        <ScoreLines
          trend={g.trend.slice(0, n)}
          leaders={ranks.filter((t) => t.points > 0).slice(0, 3)}
        />
      )}
      <div className="msGrid">
        <div className="msPane">
          <div className="msTitle">
            <Trophy size={18} />
            公开排名
            <label>
              <Search size={15} />
              <input
                type="search"
                aria-label={"查找" + label}
                placeholder={"查找" + label}
                value={search}
                onChange={(e) => query(e.target.value)}
              />
            </label>
          </div>
          <div className="msScroll">
            {ranks.map(
              (r, i) =>
                r.name.toLowerCase().includes(search.trim().toLowerCase()) && (
                  <div key={r.name} className="msRow" data-me={g.me === r.name}>
                    <b className="msIndex">{i + 1}</b>
                    <div>
                      <b>{r.name}</b>
                      <div className="msTrack">
                        <i
                          style={{
                            width:
                              (100 * r.points) / Math.max(1, ranks[0].points) +
                              "%",
                          }}
                        />
                      </div>
                    </div>
                    <small>{r.count} 题</small>
                    <strong>{r.points} pts</strong>
                  </div>
                ),
            )}
            {!ranks.some((r) =>
              r.name.toLowerCase().includes(search.trim().toLowerCase()),
            ) && <p>{search ? "没有匹配的" + label : "暂无参赛" + label}</p>}
          </div>
        </div>
        <div className="msPane">
          <div className="msTitle">
            <Flag size={18} />
            解题动态
            <button
              type="button"
              aria-pressed={first}
              onClick={() => onlyFirst(!first)}
            >
              只看首解
            </button>
          </div>
          <div className="msScroll">
            {visible.slice(0, 50).map((x, i) => (
              <div className="msRow" key={i}>
                <small>{x.time}</small>
                <div>
                  <b>{x.name}</b>
                  <small>{x.title}</small>
                </div>
                {x.first && <span>首解</span>}
                <strong>+{x.points}</strong>
              </div>
            ))}
            {!visible.length && <p>暂无公开解题记录</p>}
            {visible.length > 50 && <p>显示最近 50 条记录</p>}
          </div>
        </div>
      </div>
      <div className="msPane">
        <div className="msTitle">
          <Activity size={18} />
          赛题通过情况
        </div>
        <div className="msTasks">
          {tasks.map((t) => (
            <div key={t.id}>
              <div className="msLine">
                <small>{t.category}</small>
                <strong>
                  {t.count} / {ranks.length}
                </strong>
              </div>
              <b>{t.title}</b>
              <div className="msTrack">
                <i
                  style={{
                    width: (100 * t.count) / Math.max(1, ranks.length) + "%",
                  }}
                />
              </div>
              <small>{t.first ? "首解 · " + t.first : "暂无首解"}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
