import { useEffect, useState, useRef } from "react";
import { Nodes, type NodeStatus } from "./Coach";
import { Monitor } from "./Insights";
import { api, type Access } from "./api";
import {
  Box,
  Layers,
  Network,
  Timer,
  RefreshCw,
  Maximize,
  Activity,
  ChevronRight,
} from "lucide-react";
type Row = {
  node?: string;
  id: number;
  event: number;
  eventName: string;
  title: string;
  owner: string;
  mode: string;
  kind: string;
  tag: string;
  status: string;
  created: number;
  expires: number;
  cpu: string;
  memory: string;
  state?: string;
  cid?: string;
  network?: string;
  access: string;
  digest?: string;
};
type ImageRow = {
  tag: string;
  image_id: string;
  digest: string;
  compatible: string[];
  enabled: number | null;
  present: number;
  size: number;
  kinds: string[];
  refs: string[];
  running: number;
  builtin: boolean;
};
export type Snapshot = {
  nodes?: NodeStatus[];
  online: boolean;
  at: number;
  now: number;
  limit: number;
  policy?: {
    reserve: number;
    active: number;
    sharedFree: number;
    other: number;
  };
  rows: Row[];
  images: ImageRow[];
  apps: Record<string, string>;
  stats: {
    cpu?: number;
    memory?: number;
    disk?: number;
    total?: number;
    diskTotal?: number;
  };
  history: {
    minute: number;
    active: number;
    cpu: number | null;
    memory: number;
    disk: number;
  }[];
  recent: { at: string; op: string; target: string }[];
  tasks: { id: number; tag: string; kind: string; state: string }[];
  bank: number | null;
};
const state: Record<string, string> = {
  running: "运行中",
  starting: "启动中",
  queued: "排队中",
  closing: "回收中",
  closed: "已关闭",
  failed: "运行异常",
  pending: "等待校验",
  done: "完成",
};
const when = (n: number) => (n ? new Date(n * 1000).toLocaleString() : "—");
const size = (n: number) => (n ? (n / 1048576).toFixed(1) + " MiB" : "—");
const live = (r: Row) => !["closed", "failed"].includes(r.status);
type Run = (path: string, body: object, question?: string) => Promise<void>;
function Metrics({ values }: { values: [string, string | number][] }) {
  return (
    <div className="metrics34">
      {values.map(([label, value], i) => {
        const Icon = [Box, Layers, Timer, Activity][i % 4];
        return (
          <div className="box34" key={label}>
            <Icon size={20} />
            <div>
              <small>{label}</small>
              <strong>{value}</strong>
            </div>
          </div>
        );
      })}
    </div>
  );
}
export function Resources({ s, page }: { s: Access; page: string }) {
  const [d, set] = useState<Snapshot>(),
    [err, error] = useState(""),
    [msg, tell] = useState(""),
    [busy, lock] = useState(false),
    [count, refresh] = useState(0);
  useEffect(() => {
    let active = true,
      loading = false;
    async function load() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const data = await api<Snapshot>("admin/resources");
        if (active) {
          set(data);
          error("");
        }
      } catch (e) {
        if (active) error((e as Error).message);
      } finally {
        loading = false;
      }
    }
    void load();
    const id = setInterval(load, 5000);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, [count]);
  if (!d) return <p>{err || "读取资源快照…"}</p>;
  const online = d.online && !err;
  const run: Run = async (path, body, question) => {
    // Reservations are database settings. A stopped Worker can pick them up on startup.
    if (
      err ||
      (!online && path !== "reservation" && path !== "node-drain") ||
      busy ||
      (question && !confirm(question))
    )
      return;
    lock(true);
    try {
      tell(await api<string>("admin/" + path, body));
      refresh((n) => n + 1);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  };
  const current = d.rows.filter(live),
    used = current.filter((x) => x.status !== "queued").length;
  const cards: [string, string | number][] = [];
  if (s.rights[6] || s.rights[7] || s.rights[13])
    cards.push(
      [
        "运行实例",
        current.filter((x) => x.status === "running").length + " / " + d.limit,
      ],
      ["物理空闲", Math.max(0, d.limit - used)],
      ["排队申请", current.length - used],
    );
  if (s.rights[7] || s.rights[12])
    cards.push([
      "可用镜像",
      d.images.filter((i) => i.present && i.enabled).length,
    ]);
  if (page === "工作概览") {
    if (d.bank !== null) cards.push(["公共题目", d.bank]);
    if (d.rows.length)
      cards.push([
        "最近 40 条结束记录中异常",
        d.rows.filter((r) => r.status === "failed").length,
      ]);
    return <Metrics values={cards} />;
  }
  const writable = online && !busy;
  return (
    <div className="ops34">
      <div className="rail34">
        <small className={online ? "ready34" : "bad34"}>
          ● Worker {online ? "在线" : "离线"}
        </small>
        <small>
          采样 {when(d.at)}{" "}
          {d.now - d.at > 40 || !online ? "· 数据可能过期" : ""}
        </small>
        <button onClick={() => refresh((n) => n + 1)}>
          <RefreshCw size={14} />
          刷新
        </button>
      </div>
      {(err || msg) && <p role="status">{err || msg}</p>}
      {page !== "网络拓扑" && <Metrics values={cards} />}
      {["资源概览", "资源监控"].includes(page) &&
        (s.rights[6] || s.rights[7]) && (
          <Nodes
            nodes={d.nodes ?? []}
            limit={d.limit}
            busy={busy || !!err}
            allow={s.rights[6]}
            toggle={(n) =>
              run(
                "node-drain",
                { name: n.name, drain: !n.drain },
                (n.drain ? "恢复" : "暂停") + n.name + " 接单？",
              )
            }
          />
        )}
      {page === "资源监控" && s.rights[7] ? (
        <>
          <Monitor d={d} failed={!!err} />
          <Overview d={d} eventsOnly />
        </>
      ) : page === "镜像管理" ? (
        <Images d={d} run={run} can={s.rights[12]} ready={writable} />
      ) : page === "资源概览" ? (
        <>
          {d.policy && (
            <div className="box34 reserve41">
              <div className="between wrap">
                <h3>比赛预留</h3>
                <b>
                  {online
                    ? `预留生效 ${d.policy.active} 席 · 练习可用 ${d.policy.sharedFree} 席`
                    : "可提前设置，Worker 上线后执行"}
                </b>
              </div>
              <p>
                仅动态题比赛启用。定时赛提前 15
                分钟预留，手动赛从开赛起预留。满载时等待自然释放，不会关闭已有练习。
              </p>
              {s.rights[6] && (
                <form
                  key={d.policy.reserve}
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const reserve = Number(
                      new FormData(e.currentTarget).get("reserve"),
                    );
                    void run(
                      "reservation",
                      { reserve },
                      "确认设置比赛预留为 " + reserve + " 席？",
                    );
                  }}
                >
                  <label>
                    预留名额{" "}
                    <select name="reserve" defaultValue={d.policy.reserve}>
                      {Array.from({ length: d.limit + 1 }, (_, i) => (
                        <option key={i} value={i}>
                          {i} / {d.limit}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="btn primary" disabled={busy || !!err}>
                    保存预留
                  </button>
                </form>
              )}
            </div>
          )}
          <Overview d={d} />
        </>
      ) : (
        <Instances
          d={d}
          run={run}
          can={s.rights[6]}
          ready={writable}
          top={page === "网络拓扑"}
        />
      )}
    </div>
  );
}
function Overview({
  d,
  eventsOnly = false,
}: {
  d: Snapshot;
  eventsOnly?: boolean;
}) {
  const { stats, history } = d;
  return (
    <>
      {!eventsOnly && stats.total && (
        <div className="box34">
          <h3>主机资源</h3>
          {(["cpu", "memory", "disk"] as const).map((k, i) => (
            <div key={k} className="line34">
              <strong>{["CPU", "内存", "数据盘"][i]}</strong>
              <span>
                {i === 1
                  ? size(stats.total! * 1024)
                  : i === 2
                    ? size(stats.diskTotal!)
                    : ""}
              </span>
              <progress max={100} value={stats[k] ?? 0} />
              {stats[k] ?? "—"}%
            </div>
          ))}
          <h3>运行实例趋势 · 近 24 小时</h3>
          {history.length ? (
            <>
              <svg
                className="trend34"
                viewBox="0 0 720 110"
                preserveAspectRatio="none"
              >
                {[0, 1, 2, 3, 4].map((n) => (
                  <path
                    key={n}
                    d={"M0 " + (5 + n * 25) + "h720"}
                    stroke="currentColor"
                    opacity=".14"
                  />
                ))}
                <polyline
                  stroke="currentColor"
                  strokeWidth={3}
                  fill="none"
                  points={history
                    .map((v, i) =>
                      [
                        (i * 719) / Math.max(1, history.length - 1),
                        105 - (v.active * 100) / d.limit,
                      ].join(","),
                    )
                    .join(" ")}
                />
              </svg>
              <small>
                {when(history[0].minute * 60)} —{" "}
                {when(history.at(-1)!.minute * 60)} · 每分钟一个样本
              </small>
            </>
          ) : (
            <small>等待首个样本</small>
          )}
        </div>
      )}
      <div className="box34">
        <h3>最近调度事件</h3>
        {d.recent.map((x, i) => (
          <div className="line34" key={i}>
            <small>{x.at} UTC</small>
            <strong>{x.target}</strong>
            {(
              {
                "lab-ready": "启动完成",
                "lab-recycled": "已回收",
                "lab-failed": "运行异常",
                "lab-start": "申请实例",
                "lab-close": "回收申请",
                "lab-extend": "延长时限",
                "lab-reserve": "调整预留",
              } as Record<string, string>
            )[x.op] || x.op}
          </div>
        ))}
        {!d.recent.length && <small>暂无记录或缺少监控权限</small>}
      </div>
    </>
  );
}
function Images({
  d,
  run,
  can,
  ready,
}: {
  d: Snapshot;
  run: Run;
  can: boolean;
  ready: boolean;
}) {
  const [query, filter] = useState(""),
    [pick, choose] = useState<Record<string, string>>({});
  return (
    <div className="box34">
      <div className="rail34">
        <input
          placeholder="搜索镜像或题型"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        {can && (
          <button
            disabled={!ready}
            onClick={() => run("images/register", { action: "refresh" })}
          >
            同步白名单
          </button>
        )}
      </div>
      <small>
        仅显示运维白名单内的本地镜像。校验使用空闲名额，成功后按镜像 ID
        启动新实例。
      </small>
      {d.images
        .filter((x) =>
          [x.tag, ...x.kinds.map((k) => d.apps[k])]
            .join(" ")
            .toLowerCase()
            .includes(query.toLowerCase()),
        )
        .map((x) => {
          const k = pick[x.tag] || x.compatible[0];
          return (
            <div key={x.tag} className="image34">
              <div className="rail34">
                <Box size={20} />
                <strong>{x.tag}</strong>
                <b>
                  {!x.digest
                    ? "缺失"
                    : !x.compatible.length
                      ? "架构不匹配"
                      : x.enabled === null
                        ? "未登记"
                        : !x.present
                          ? "镜像变化，暂停申请"
                          : x.enabled
                            ? "可用"
                            : "已停用"}
                </b>
              </div>
              <div className="rail34">
                <code title={x.digest}>{x.digest?.slice(7, 19) || "—"}</code>
                <small>
                  {size(x.size)} · {x.running} 实例
                </small>
                {x.kinds.map((t) => (
                  <span key={t}>{d.apps[t]}</span>
                ))}
              </div>
              <details>
                <summary>镜像详情 · {x.refs.length} 项引用</summary>
                <p>本地 ID　{x.digest || "—"}</p>
                <p>已登记　{x.image_id || "—"}</p>
                {x.refs.map((t) => (
                  <p key={t}>{t}</p>
                ))}
              </details>
              {can && (
                <div className="rail34">
                  {x.enabled !== null && (
                    <button
                      disabled={!ready}
                      onClick={() =>
                        run(
                          "images/register",
                          { action: "toggle", tag: x.tag, enabled: !x.enabled },
                          "仅影响新申请，确认切换？",
                        )
                      }
                    >
                      {x.enabled ? "停用" : "启用"}
                    </button>
                  )}
                  {!!x.compatible.length && (
                    <>
                      <select
                        aria-label="绑定题型"
                        value={k}
                        onChange={(e) =>
                          choose({ ...pick, [x.tag]: e.target.value })
                        }
                      >
                        {x.compatible.map((a) => (
                          <option key={a} value={a}>
                            {d.apps[a]}
                          </option>
                        ))}
                      </select>
                      <button
                        className="green"
                        disabled={!ready || !!x.running}
                        onClick={() =>
                          run(
                            "images/register",
                            { tag: x.tag, kind: k, digest: x.digest },
                            "确认校验并绑定 " + d.apps[k] + "？",
                          )
                        }
                      >
                        校验并绑定
                      </button>
                    </>
                  )}
                  {!x.builtin && x.enabled !== null && (
                    <button
                      disabled={
                        !ready ||
                        !!(x.running || x.kinds.length || x.refs.length)
                      }
                      onClick={() =>
                        run(
                          "images/register",
                          { tag: x.tag, action: "unregister" },
                          "只取消平台登记，确认继续？",
                        )
                      }
                    >
                      取消登记
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      <h3>最近校验任务</h3>
      {d.tasks.map((t) => (
        <div className="line34" key={t.id}>
          #{t.id} {t.tag || "刷新"} · {d.apps[t.kind]} <b>{state[t.state]}</b>
        </div>
      ))}
    </div>
  );
}
function Instances({
  d,
  run,
  can,
  ready,
  top,
}: {
  d: Snapshot;
  run: Run;
  can: boolean;
  ready: boolean;
  top: boolean;
}) {
  const [filter, query] = useState(""),
    [mode, set] = useState(""),
    [status, select] = useState(""),
    [ids, choose] = useState<number[]>([]),
    [id, focus] = useState(0);
  const rows = d.rows.filter(
    (x) =>
      (!top || live(x)) &&
      (!status || x.status === status) &&
      (!mode || String(x.event) === mode) &&
      [x.title, x.id, x.owner, x.eventName, x.tag]
        .join(" ")
        .toLowerCase()
        .includes(filter.toLowerCase()),
  );
  const visible = rows
    .filter((x) => ids.includes(x.id) && live(x))
    .map((x) => x.id);
  const x = rows.find((x) => x.id === id);
  const act = (ids: number[], action: string) =>
    run(
      "containers/" + ids[0] + "/actions",
      { ids, action },
      "确认对实例 " +
        ids.join(", ") +
        " 执行" +
        (action === "extend" ? "延长 15 分钟" : "取消或回收") +
        "？",
    );
  const running = rows.filter((x) => x.cid);
  return (
    <>
      {top && (
        <Metrics
          values={[
            ["活动实例", rows.length],
            ["容器节点", running.length],
            [
              "本地访问",
              running.filter((x) => x.access === "Unix Socket").length,
            ],
            [
              "网络隔离",
              !running.length
                ? "无容器"
                : running.every((x) => x.network === "none")
                  ? "全部隔离"
                  : "需检查",
            ],
          ]}
        />
      )}
      <div className="rail34">
        <input
          value={filter}
          placeholder="搜索题目、实例、用户或队伍"
          onChange={(e) => query(e.target.value)}
        />
        <select value={mode} onChange={(e) => set(e.target.value)}>
          <option value="">全部来源</option>
          {Array.from(new Map(d.rows.map((x) => [x.event, x.eventName]))).map(
            ([i, n]) => (
              <option value={i} key={i}>
                {n}
              </option>
            ),
          )}
        </select>
        <select value={status} onChange={(e) => select(e.target.value)}>
          <option value="">全部状态</option>
          {Object.entries(state)
            .slice(0, top ? 4 : 6)
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
        {!top && can && (
          <button
            disabled={!ready || !visible.length}
            onClick={() => act(visible, "close")}
          >
            批量回收 ({visible.length})
          </button>
        )}
      </div>
      <div className={"split34 " + (x || top ? "detail34" : "")}>
        {top ? (
          <Graph rows={rows} focus={focus} id={id} />
        ) : (
          <div className="box34">
            <small>活动实例及最近 40 条结束记录</small>
            {rows.map((r) => (
              <div key={r.id} className="line34">
                {can && live(r) && (
                  <input
                    aria-label={"选择实例" + r.id}
                    type="checkbox"
                    checked={ids.includes(r.id)}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...ids, r.id]
                          : ids.filter((n) => n !== r.id),
                      )
                    }
                  />
                )}
                <button onClick={() => focus(r.id)}>
                  <strong>
                    #{r.id} {r.title}
                  </strong>
                </button>
                <span>
                  {r.owner} · {r.eventName}
                </span>
                <b>{state[r.status]}</b>
                <small>
                  {live(r) && r.expires
                    ? Math.max(0, Math.ceil((r.expires - d.now) / 60)) + " 分钟"
                    : ""}
                </small>
                <button aria-label="实例详情" onClick={() => focus(r.id)}>
                  <ChevronRight size={16} />
                </button>
              </div>
            ))}
            {!rows.length && <p>没有匹配的实例</p>}
          </div>
        )}
        {x ? (
          <div className="box34 inspect34">
            <button onClick={() => focus(0)}>关闭详情 ×</button>
            <h3>
              #{x.id} · {x.title}
            </h3>
            {Object.entries({
              调度节点: x.node ?? "—",
              所属: x.eventName + " / " + x.owner,
              平台状态: state[x.status],
              容器状态: x.state,
              "容器 ID": x.cid,
              镜像: x.tag,
              网络: x.network === "none" ? "none · 无独立 IP" : x.network,
              访问: x.access,
              "CPU / 内存": [x.cpu, x.memory].filter(Boolean).join(" / "),
              资源上限: "0.5 CPU · 128 MiB",
              申请: when(x.created),
              到期: when(x.expires),
            }).map(([t, v]) => (
              <p key={t}>
                <small>{t}</small>
                <br />
                {v || "—"}
              </p>
            ))}
            {x.status === "failed" && (
              <small>
                实例启动失败或意外退出，请核查镜像状态与 Worker 日志。
              </small>
            )}
            {can && live(x) && (
              <div className="rail34">
                {x.status === "running" && (
                  <button
                    disabled={!ready}
                    onClick={() => act([x.id], "extend")}
                  >
                    延长 15 分钟
                  </button>
                )}
                <button
                  className="danger"
                  disabled={!ready || x.status === "closing"}
                  onClick={() =>
                    act([x.id], x.status === "queued" ? "cancel" : "close")
                  }
                >
                  {x.status === "queued" ? "取消排队" : "强制回收"}
                </button>
              </div>
            )}
          </div>
        ) : (
          top && (
            <div className="box34 inspect34">
              <Network size={26} />
              <h3>训练资源池</h3>
              <p>单机 · 最多 {d.limit} 个并发实例</p>
              <p>
                实线表示站点反向代理，虚线表示调度和本地访问。离线题面由 Worker
                读取。
              </p>
              <small>选中节点查看实际网络模式。队列中的申请不占用容器。</small>
            </div>
          )
        )}
      </div>
    </>
  );
}
function Graph({
  rows,
  id,
  focus,
}: {
  rows: Row[];
  id: number;
  focus: (i: number) => void;
}) {
  const [zoom, scale] = useState(1),
    [points, place] = useState<Record<string, number[]>>({});
  const drag = useRef<{ key: string; x: number; y: number } | null>(null);
  const nodes = rows.filter((x) => x.cid);
  const width = Math.max(640, nodes.length * 154);
  const node = (
    k: string,
    x: number,
    y: number,
    title: string,
    sub: string,
    num = 0,
  ) => ({ k, x, y, title, sub, num });
  const all = [
    node("gateway", width / 2, 50, "Nginx", "HTTPS"),
    node("api", width * 0.32, 163, "FastAPI", "授权访问"),
    node("worker", width * 0.68, 163, "Worker", "调度与回收"),
    ...nodes.map((r, i) =>
      node(
        String(r.id),
        ((i + 0.5) * width) / nodes.length,
        335,
        "#" + r.id + " · " + r.owner.slice(0, 8),
        r.network + " / " + r.state,
        r.id,
      ),
    ),
  ];
  for (const n of all) if (points[n.k]) [n.x, n.y] = points[n.k];
  const edges = [
    [0, 1],
    ...nodes.flatMap((r, i) =>
      r.access === "Unix Socket"
        ? [
            [2, 3 + i],
            [1, 3 + i],
          ]
        : [[2, 3 + i]],
    ),
  ];
  return (
    <div className="box34 graph34">
      <div className="rail34">
        <button onClick={() => scale(Math.max(0.55, zoom - 0.2))}>−</button>
        <small>{Math.round(zoom * 100)}%</small>
        <button onClick={() => scale(Math.min(3, zoom + 0.2))}>＋</button>
        <button
          onClick={() => {
            scale(1);
            place({});
          }}
        >
          <Maximize size={14} />
          适应画布
        </button>
      </div>
      <svg
        viewBox={`0 0 ${width} 420`}
        onPointerMove={(e) => {
          const a = drag.current;
          if (!a) return;
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
            e.currentTarget.getScreenCTM()!.inverse(),
          );
          place({
            ...points,
            [a.key]:
              a.key === "pan"
                ? [p.x - a.x, p.y - a.y]
                : [
                    (p.x - a.x - (points.pan?.[0] || 0)) / zoom,
                    (p.y - a.y - (points.pan?.[1] || 0)) / zoom,
                  ],
          });
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onPointerDown={(e) => {
          const svg = e.currentTarget;
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
            svg.getScreenCTM()!.inverse(),
          );
          const n = all.find(
            (n) =>
              n.k ===
              (e.target as SVGElement)
                .closest("g[data-key]")
                ?.getAttribute("data-key"),
          );
          const a = n
            ? [
                n.x * zoom + (points.pan?.[0] || 0),
                n.y * zoom + (points.pan?.[1] || 0),
              ]
            : points.pan || [0, 0];
          if (n?.num) focus(n.num);
          svg.setPointerCapture(e.pointerId);
          drag.current = { key: n?.k || "pan", x: p.x - a[0], y: p.y - a[1] };
        }}
      >
        <g transform={`translate(${points.pan || [0, 0]}) scale(${zoom})`}>
          {edges.map(([a, b]) => (
            <line
              key={a + "-" + b}
              x1={all[a].x}
              y1={all[a].y}
              x2={all[b].x}
              y2={all[b].y}
              stroke={a === 2 ? "#919fac" : "currentColor"}
              strokeWidth="2"
              strokeDasharray={a ? "6 5" : undefined}
            />
          ))}
          {all.map((n) => (
            <g
              key={n.k}
              data-key={n.k}
              transform={`translate(${n.x},${n.y})`}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") focus(n.num);
              }}
            >
              <rect
                className={n.num && n.num === id ? "sel34" : ""}
                x="-70"
                y="-31"
                rx="12"
                width="140"
                height="62"
              />
              <text y="-3">{n.title}</text>
              <text y="17" fontSize="12">
                {n.sub}
              </text>
            </g>
          ))}
        </g>
      </svg>
      {!nodes.length && <p>当前筛选范围内没有已采样容器。</p>}
      <div className="rail34">
        {rows.map((r) => (
          <button key={r.id} onClick={() => focus(r.id)}>
            #{r.id} · {state[r.status]}
          </button>
        ))}
      </div>
    </div>
  );
}
