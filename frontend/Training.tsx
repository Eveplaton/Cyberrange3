import {reactTo} from "./Orb";
import { QuickTools } from "./QuickTools";
import { useEffect, useState, useRef } from "react";
import {
  Box,
  Star,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  Search,
  ChevronRight,
  Activity,
} from "lucide-react";
import { api, type Open, type Asset } from "./api";
import { Preview } from "./Library";
import "./training.css";

export type Q = {
  id: number;
  title: string;
  version: number;
  kind: string;
  category: string;
  tags: string;
  difficulty: string;
  count: number;
  passed: number | null;
  last: number | null;
  saved: boolean;
};
type Detail = {
  version: number;
  prompt: string;
  sample: string;
  files: Asset[];
  history: [number, number][];
};
type Instance = {
  id: number;
  kind: string;
  created: number;
  mode: string;
  event: number;
  task: number;
  owner: string;
  status: string;
  expires: number | null;
  memory: string | null;
  cpu: string | null;
  renewals: number;
};
type Info = Instance & {
  online: boolean;
  enabled: boolean;
  position?: number;
  queueNote?: string;
  material?: string;
  now: number;
};
type Overview = {
  online: boolean;
  limit: number;
  rows: Instance[];
  failures: Instance[];
  images: {
    tag: string;
    present: number;
    enabled: number;
    image_id: string | null;
  }[];
  mapping: Record<string, string>;
  apps: Record<string, string>;
};
const names: Record<string, string> = {
  cards: "算式工坊 · 24 点",
  jugs: "精确一升",
  grid: "九宫信标",
  logs: "日志分析实验室",
  config: "安全配置检查",
  timeline: "事件时间线还原",
};
const states: Record<string, string> = {
  idle: "未启动",
  queued: "等待分配",
  starting: "启动中",
  running: "运行中",
  closing: "回收中",
  closed: "已关闭",
  failed: "启动或运行异常",
};
function when(t: number) {
  return new Date(t * 1000).toLocaleString("zh-CN", { hour12: false });
}
export function useData<T>(path: string, period = 0) {
  const [data, set] = useState<T>(),
    [error, tell] = useState(""),
    [refresh, bump] = useState(0);
  const reload = () => bump((x) => x + 1);
  useEffect(() => {
    let live = true,
      pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const v = await api<T>(path);
        if (live) {
          set(v);
          tell("");
        }
      } catch (e) {
        if (live) {
          tell((e as Error).message);
          set(undefined);
        }
      } finally {
        pending = false;
      }
    }
    void load();
    if (path.startsWith("environments/"))
      window.addEventListener("labs-change", load);
    const timer = period
      ? setInterval(() => {
          if (!document.hidden) void load();
        }, period)
      : undefined;
    return () => {
      live = false;
      window.removeEventListener("labs-change", load);
      clearInterval(timer);
    };
  }, [path, refresh, period]);
  return { data, error, reload };
}
export function Lab({
  event = 0,
  task,
  kind,
}: {
  event?: number;
  task: number;
  kind: string;
}) {
  const path = "environments/" + event + "/" + task;
  const { data: d, error, reload } = useData<Info>(path, 3500);
  const [busy, lock] = useState(false),
    [msg, tell] = useState("");
  async function act(op: string) {
    lock(true);
    tell("");
    try {
      await api(
        path + "/" + op + (op !== "start" && d?.id ? "?instance=" + d.id : ""),
        {},
      );
      window.dispatchEvent(new Event("labs-change"));
      reload();
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const open =
    d && ["running", "queued", "starting", "closing"].includes(d.status);
  return (
    <div className="lab">
      <div className="toolbar">
        <Box size={18} />
        <b>{names[kind]}</b>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("labs-show"))}
        >
          我的环境
        </button>
        <small>{d ? states[d.status] : "连接中"}</small>
      </div>
      {d && !d.online && (
        <p>环境服务暂不可用，请联系管理员检查 Docker 服务。</p>
      )}
      {d?.position && (
        <p>
          队列第 {d.position} 位 · {d.queueNote || "正式比赛优先"}
        </p>
      )}
      {d?.status === "running" && d.expires && (
        <p>
          剩余 {Math.max(0, Math.ceil((d.expires - d.now) / 60))} 分钟 · 已续期{" "}
          {d.renewals}/2
        </p>
      )}
      {d?.online && !d.enabled && !open && <p>此镜像已停用或尚未安装。</p>}
      {d?.material && (
        <>
          <pre>{d.material}</pre>
          <a
            className="room-open"
            href={"#/room/" + d.id}
            target="_blank"
            rel="noopener noreferrer"
          >
            打开独立页面 ↗
          </a>
        </>
      )}
      <div className="toolbar">
        {open ? (
          <>
            {d.status === "running" && (
              <button
                type="button"
                disabled={busy || d.renewals >= 2 || !d.online}
                onClick={() => act("renew")}
              >
                续期 15 分钟
              </button>
            )}
            <button
              type="button"
              disabled={busy || d.status === "closing"}
              onClick={() => {
                if (confirm("关闭后本次材料失效，确认关闭？")) act("close");
              }}
            >
              关闭环境
            </button>
          </>
        ) : (
          <button
            type="button"
            className="green"
            disabled={busy || !d?.online || !d.enabled}
            onClick={() => act("start")}
          >
            启动环境 · 30 分钟
          </button>
        )}
      </div>
      <small role="status">{msg || error}</small>
    </div>
  );
}
export function Monitor({ canClose }: { canClose: boolean }) {
  const {
    data: d,
    error,
    reload,
  } = useData<Overview>("admin/environments", 5000);
  const [msg, tell] = useState("");
  async function close(i: number) {
    if (!confirm("强制回收实例 #" + i + "？")) return;
    try {
      await api("admin/environments/" + i + "/close", {});
      tell("已请求回收");
      reload();
    } catch (e) {
      tell((e as Error).message);
    }
  }
  if (!d) return <p>{error || "读取环境信息…"}</p>;
  const queue = d.rows.filter((x) => x.status === "queued"),
    active = d.rows.filter((x) => x.status !== "queued");
  return (
    <div className="train">
      <div className="lab">
        <div className="toolbar">
          <Activity size={17} />
          <b>{d.online ? "调度服务在线" : "调度服务离线"}</b>
          <button className="right" onClick={reload}>
            刷新
          </button>
        </div>
        <div className="train-stats">
          {[
            ["运行及回收", active.length],
            ["剩余名额", d.online ? Math.max(0, d.limit - active.length) : 0],
            ["等待队列", queue.length],
            ["内存配额", 128 * d.limit + " MB"],
          ].map(([a, b]) => (
            <div key={a}>
              <small>{a}</small>
              <b>{b}</b>
            </div>
          ))}
        </div>
        <small>
          教学应用 · {Object.values(d.apps).join(" / ")}　每实例 128 MB · 0.5
          CPU
        </small>
      </div>
      <p role="status">{msg}</p>
      <details className="image-list">
        <summary>镜像管理 · {d.images.length} 个镜像</summary>
        {d.images.map((im) => (
          <article key={im.tag}>
            <div>
              <code>{im.tag}</code>
              <small>
                {Object.keys(d.mapping)
                  .filter((k) => d.mapping[k] === im.tag)
                  .map((k) => d.apps[k])
                  .join(" / ")}
              </small>
              <small>
                {im.present
                  ? "本机已安装 · " + im.image_id?.slice(7, 19)
                  : "未安装"}{" "}
                · {im.enabled ? "已启用" : "已停用"} ·{" "}
                {active.filter((x) => d.mapping[x.kind] === im.tag).length}{" "}
                个实例
              </small>
            </div>
            {canClose && (
              <button
                className="right"
                onClick={async () => {
                  if (
                    im.enabled &&
                    !confirm(
                      "停用后将拒绝新申请，运行中的环境仍然可用。确认停用？",
                    )
                  )
                    return;
                  try {
                    tell(
                      await api<string>("admin/images/" + im.tag, {
                        enabled: !im.enabled,
                      }),
                    );
                    reload();
                  } catch (e) {
                    tell((e as Error).message);
                  }
                }}
              >
                {im.enabled ? "停用" : "启用"}
              </button>
            )}
          </article>
        ))}
      </details>
      {[active, queue, d.failures].map((rows, j) => (
        <div key={j}>
          <h3>{["运行实例", "等待队列", "最近异常"][j]}</h3>
          {!rows.length ? (
            <p>暂无记录</p>
          ) : (
            rows.map((x) => (
              <article key={x.id}>
                <b>
                  #{x.id} · {x.owner}
                </b>
                <div>
                  {names[x.kind]} ·{" "}
                  {x.event ? "赛事 #" + x.event : "练习 P" + x.task} ·{" "}
                  {states[x.status]}
                  <small>
                    申请 {when(x.created)}{" "}
                    {x.expires ? " · 到期 " + when(x.expires) : ""}{" "}
                    {x.memory && " · " + x.memory + " / CPU " + x.cpu}
                  </small>
                </div>
                {canClose && j !== 2 && (
                  <button className="right" onClick={() => close(x.id)}>
                    强制回收
                  </button>
                )}
              </article>
            ))
          )}
        </div>
      ))}
    </div>
  );
}
import { Coach } from "./Coach";
function DetailView({
  inMatch,
  q,
  back,
  save,
  refresh,
}: {
  inMatch: boolean;
  q: Q;
  back: () => void;
  save: () => void;
  refresh: () => void;
}) {
  const path = "practice/" + q.id;
  const { data: d, error, reload } = useData<Detail>(path);
  const [msg, tell] = useState(""),
    [busy, lock] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function submit() {
    if (!d || !input.current) return;
    lock(true);
    try {
      const pass = await api<boolean>(path + "/submit", {
        version: d.version,
        value: input.current.value,
      });
      reactTo(pass ? "cheer" : "think");
      tell(pass ? "回答正确，已记录练习进度" : "回答有误，请再试一次");
      input.current.value = "";
      reload();
      refresh();
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <div className="toolbar">
        <button onClick={back}>← 返回题库</button>
        <button className="right" onClick={save}>
          <Star size={16} fill={q.saved ? "currentColor" : "none"} />
          {q.saved ? "已收藏" : "收藏"}
        </button>
      </div>
      {!d ? (
        <p>{error || "加载中…"}</p>
      ) : d.version !== q.version ? (
        <button onClick={refresh}>题目已更新，点击刷新</button>
      ) : (
        <div className="split practice-split">
          <div className="panel">
            <div className="eyebrow">
              P{q.id}　
              <span
                className="category"
                title={q.category}
                data-category={q.category}
              >
                {q.category}
              </span>
              　<span className={"level d" + q.difficulty}>{q.difficulty}</span>
            </div>
            <h2>{q.title}</h2>
            <QuickTools />
            <Preview text={d.prompt} />
            {!inMatch && (
              <Coach
                key={String(d.history[0]?.[0]) + ":" + d.history.length}
                id={q.id}
                version={d.version}
              />
            )}
            {d.sample && (
              <details>
                <summary>查看提示</summary>
                <Preview text={d.sample} />
              </details>
            )}
            {d.files.map((f) => (
              <p key={f.id}>
                <a href={"/api/" + path + "/files/" + f.id}>
                  下载附件 · {f.name}
                </a>
              </p>
            ))}
          </div>
          <div className="panel">
            {q.kind && <Lab task={q.id} kind={q.kind} />}
            <div className="eyebrow">
              {q.passed ? "已完成" : "自主练习"} · {q.count} 人通过
            </div>
            <h3>提交答案</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <input
                ref={input}
                aria-label="练习答案"
                placeholder="输入答案"
                required
                maxLength={512}
              />
              <button className="green" disabled={busy}>
                提交答案
              </button>
            </form>
            <p role="status">{msg}</p>
            <h3>我的提交</h3>
            {!d.history.length && <small>还没有提交记录</small>}
            {d.history.map(([t, ok], i) => (
              <p key={i}>
                <small>
                  {when(t)}　{ok ? "正确" : "未通过"}
                </small>
              </p>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
export function Practice({
  user,
  open,
  inMatch,
}: {
  user: string | null;
  open: Open;
  inMatch: boolean;
}) {
  const { data, error, reload } = useData<Q[]>("practice");
  const [id, select] = useState(() =>
      Number(
        location.hash.match(/^#\/practice\/(\d+)$/)?.[1] ??
          sessionStorage.getItem("selectedPractice"),
      ),
    ),
    [msg, tell] = useState(""),
    [page, to] = useState(0);
  const [filters, set] = useState({
    category: sessionStorage.getItem("cr.category") || "",
    difficulty: "",
    kind: "",
    state: "",
    query: "",
  });
  useEffect(() => {
    sessionStorage.removeItem("cr.category");
    if (user && location.hash.startsWith("#/practice/"))
      history.replaceState(null, "", "#/practice");
    if (user) sessionStorage.removeItem("selectedPractice");
    else if (id) open("登录");
  }, [user]);
  if (!data) return <p>{error || "读取题库…"}</p>;
  const categories = [
    ...new Set(
      [...data.map((q) => q.category), filters.category].filter(Boolean),
    ),
  ];
  const focused = data.find((q) => q.id === id);
  const done = data.filter((q) => q.passed).length;
  const state = (q: Q) =>
    q.passed === 1 ? "已完成" : q.passed === 0 ? "尝试过" : "未开始";
  const type = (q: Q) => (q.kind ? "Docker 环境" : "静态题");
  const visible = data.filter(
    (q) =>
      (!filters.category || q.category === filters.category) &&
      (!filters.difficulty || q.difficulty === filters.difficulty) &&
      (!filters.kind || type(q) === filters.kind) &&
      (!filters.state ||
        (filters.state === "已收藏"
          ? q.saved
          : filters.state === "近期练习"
            ? q.last
            : state(q) === filters.state)) &&
      ("P" + q.id + " " + q.title + " " + q.tags)
        .toLowerCase()
        .includes(filters.query.trim().toLowerCase()),
  );
  if (filters.state === "近期练习")
    visible.sort((a, b) => (b.last || 0) - (a.last || 0));
  function choose(q: Q) {
    if (!user) {
      sessionStorage.setItem("selectedPractice", String(q.id));
      open("登录");
      return;
    }
    window.scrollTo(0, 0);
    select(q.id);
    tell("");
  }
  async function save(q: Q) {
    if (!user) return open("登录");
    try {
      await api("practice/" + q.id + "/favorite", { saved: !q.saved });
      reload();
    } catch (e) {
      tell((e as Error).message);
    }
  }
  function field(
    key: "category" | "difficulty" | "kind" | "state",
    label: string,
    options: string[],
  ) {
    return (
      <select
        aria-label={label}
        value={filters[key]}
        onChange={(e) => {
          set({ ...filters, [key]: e.target.value });
          to(0);
        }}
      >
        <option value="">全部{label}</option>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    );
  }
  const index = Math.min(page, Math.max(0, Math.ceil(visible.length / 12) - 1));
  return (
    <div className="train">
      {msg && <p>{msg}</p>}
      {focused && user ? (
        <DetailView
          key={focused.id + "-" + focused.version}
          q={focused}
          inMatch={inMatch}
          save={() => save(focused)}
          back={() => {
            select(0);
            reload();
          }}
          refresh={reload}
        />
      ) : (
        <>
          <div className="title between">
            <div>
              <h1>题库</h1>
              <p>
                共 {data.length} 道题目{" "}
                {user ? " · 已完成 " + done + " 道" : " · 登录后可查看题面"}
              </p>
            </div>
            <button
              className="btn"
              aria-pressed={filters.state === "已收藏"}
              onClick={() => {
                if (!user) return open("登录");
                set({
                  ...filters,
                  state: filters.state === "已收藏" ? "" : "已收藏",
                });
                to(0);
              }}
            >
              <Star />
              我的收藏
            </button>
          </div>
          <div className="controls">
            <label className="find">
              <Search />
              <input
                type="search"
                aria-label="搜索练习"
                placeholder="搜索题目、编号或标签"
                value={filters.query}
                onChange={(e) => {
                  set({ ...filters, query: e.target.value });
                  to(0);
                }}
              />
            </label>
            {field("difficulty", "难度", [
              "入门",
              "简单",
              "中等",
              "困难",
              "专家",
            ])}
            {field("kind", "类型", ["静态题", "Docker 环境"])}
            {field("state", "状态", [
              "未开始",
              "尝试过",
              "已完成",
              "已收藏",
              "近期练习",
            ])}
          </div>
          <div className="tabs">
            {["", ...categories].map((cat) => (
              <button
                key={cat}
                aria-pressed={filters.category === cat}
                onClick={() => {
                  set({ ...filters, category: cat });
                  to(0);
                }}
              >
                {cat || "全部"}
              </button>
            ))}
          </div>
          <div className="surface table">
            <div className="qrow head">
              {[
                "状态",
                "编号",
                "题目名称",
                "方向",
                "难度",
                "通过人数",
                "收藏",
              ].map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            {visible.slice(index * 12, index * 12 + 12).map((q) => (
              <div className="qrow" key={q.id}>
                <span
                  className={"row s" + (q.passed === 0 ? "尝试中" : state(q))}
                >
                  {q.passed ? (
                    <CheckCircle2 />
                  ) : q.last ? (
                    <Clock3 />
                  ) : (
                    <BookOpen />
                  )}
                  <span>{state(q)}</span>
                </span>
                <small>P{q.id}</small>
                <button className="row problemTitle" onClick={() => choose(q)}>
                  <b>{q.title}</b>
                  {q.kind && (
                    <small className="row docker">
                      <Box />
                      Docker
                    </small>
                  )}
                </button>
                <span
                  className="category"
                  title={q.category}
                  data-category={q.category}
                >
                  {q.category}
                </span>
                <span className={"level d" + q.difficulty}>
                  {q.difficulty || "未分级"}
                </span>
                <span>{q.count}</span>
                <button
                  className="icon star"
                  aria-label={(q.saved ? "取消收藏" : "收藏") + q.title}
                  aria-pressed={q.saved}
                  onClick={() => save(q)}
                >
                  <Star fill={q.saved ? "currentColor" : "none"} />
                </button>
              </div>
            ))}
            {!visible.length && (
              <div className="empty">
                <BookOpen />
                {data.length
                  ? "未找到匹配的练习"
                  : "暂无公开练习，等待教师发布"}
              </div>
            )}
            <div className="pager">
              <small>
                共 {visible.length} 题 · 第 {index + 1} 页
              </small>
              <button
                className="right"
                disabled={!index}
                onClick={() => to(index - 1)}
              >
                上一页
              </button>
              <button
                disabled={visible.length <= (index + 1) * 12}
                onClick={() => to(index + 1)}
              >
                下一页
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
