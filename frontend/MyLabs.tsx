import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { Box, RefreshCw, X, ExternalLink, Clock3 } from "lucide-react";
import { api } from "./api";
import "./myLabs.css";
type Lab = {
  id: number;
  event: number;
  task: number;
  title: string;
  eventName: string;
  team: string | null;
  status: "running" | "starting" | "queued" | "closing";
  expires: number | null;
  position: number | null;
  queueNote?: string;
  renewals: number;
  mode: "review" | "match" | "practice";
};
export type List = { now: number; online: boolean; rows: Lab[] };
export const states = {
  running: "运行中",
  starting: "启动中",
  queued: "排队中",
  closing: "回收中",
};
function clock(n: number) {
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}
export function MyLabs({ onLoad }: { onLoad?: (value?: List) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, set] = useState<List>(),
    [err, fail] = useState(""),
    [msg, tell] = useState(""),
    [active, open] = useState(false),
    [busy, lock] = useState(false),
    [step, reload] = useState(0),
    [now, tick] = useState(0);
  const previous = useRef<Lab[]>([]);
  const [ready, notify] = useState("");
  useEffect(() => {
    if (!data) return;
    const started = data.rows.find(
      (x) =>
        x.status === "running" &&
        previous.current.some(
          (old) =>
            old.id === x.id && ["queued", "starting"].includes(old.status),
        ),
    );
    previous.current = data.rows;
    if (started) notify(started.title);
  }, [data]);
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => notify(""), 6500);
    return () => clearTimeout(id);
  }, [ready]);
  const refresh = () => reload((n) => n + 1);
  useEffect(() => {
    let live = true,
      pending = false,
      offset = 0;
    async function load() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const d = await api<List>("environments");
        if (live) {
          offset = d.now - Date.now() / 1000;
          tick(d.now);
          set(d);
          onLoad?.(d);
          fail("");
        }
      } catch (e) {
        if (live) {
          set(undefined);
          onLoad?.();
          fail((e as Error).message);
        }
      } finally {
        pending = false;
      }
    }
    void load();
    const poll = setInterval(load, active ? 4000 : 20000);
    const timer = active
      ? setInterval(() => {
          if (offset) tick(Math.floor(Date.now() / 1000 + offset));
        }, 1000)
      : undefined;
    function display() {
      tell("");
      if (!ref.current?.open) ref.current?.showModal();
      open(true);
    }
    window.addEventListener("labs-change", refresh);
    window.addEventListener("labs-show", display);
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      clearInterval(poll);
      clearInterval(timer);
      window.removeEventListener("labs-change", refresh);
      window.removeEventListener("labs-show", display);
      document.removeEventListener("visibilitychange", load);
    };
  }, [active, step, onLoad]);
  async function act(x: Lab, op: "renew" | "close") {
    if (
      op === "close" &&
      !confirm(
        (x.team ? "所有队员将失去访问权限。" : "") +
          (x.status === "queued"
            ? "确定取消排队？"
            : "关闭后本次 Flag 和材料失效，确定关闭？"),
      )
    )
      return;
    lock(true);
    tell("");
    try {
      await api(
        "environments/" +
          x.event +
          "/" +
          x.task +
          "/" +
          op +
          "?instance=" +
          x.id,
        {},
      );
      tell(op === "renew" ? "已续期 15 分钟" : "已提交回收申请");
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
      refresh();
    }
  }
  const rows = data?.rows.filter((x) => !x.expires || x.expires > now) || [];
  return (
    <>
      <button
        type="button"
        className="btn topLabs"
        title="我的环境"
        aria-label={"我的环境，" + rows.length + " 个"}
        onClick={() => window.dispatchEvent(new Event("labs-show"))}
      >
        <Box size={18} />
        <span>我的环境</span>
        {rows.length > 0 && <span className="count">{rows.length}</span>}
      </button>
      {ready &&
        !active &&
        createPortal(
          <button
            className="labReady41"
            type="button"
            onClick={() => {
              notify("");
              window.dispatchEvent(new Event("labs-show"));
            }}
          >
            <Box size={18} />
            <span role="status">{ready} 已就绪 · 查看环境</span>
          </button>,
          document.body,
        )}
      {createPortal(
        <dialog
          ref={ref}
          aria-label="我的环境"
          className="mineLabs"
          onClose={() => open(false)}
          onClick={(e) => {
            if (e.target === ref.current) ref.current.close();
          }}
        >
          <div className="mineBody">
            <div className="mineBar">
              <strong>我的环境</strong>
              <button onClick={refresh} title="刷新环境">
                <RefreshCw size={16} />
              </button>
              <button
                aria-label="关闭面板"
                onClick={() => ref.current?.close()}
              >
                <X size={19} />
              </button>
            </div>
            <small>个人练习与参赛环境 · 每 4 秒更新</small>
            <p role="status">
              {err ||
                msg ||
                (!data
                  ? "正在获取环境…"
                  : !data.online
                    ? "调度服务暂时离线，等待恢复。"
                    : "")}
            </p>
            {data && !rows.length && (
              <div className="mineEmpty">
                <Box size={36} />
                <h3>暂无活动环境</h3>
                <p>启动动态题目后，可以在这里找回环境。</p>
                <a href="#/practice" target="_blank" rel="noopener noreferrer">
                  浏览题库 ↗
                </a>
              </div>
            )}
            {rows.map((x) => {
              const left = (x.expires || 0) - now,
                running = x.status === "running" && left > 0;
              return (
                <div className="mineCard" key={x.id}>
                  <div className="mineBar">
                    <small>
                      #{x.id}　
                      {
                        {
                          practice: "个人练习",
                          review: "赛后复现",
                          match: "正式比赛",
                        }[x.mode]
                      }
                    </small>
                    <b>{states[x.status]}</b>
                  </div>
                  <h3>{x.title}</h3>
                  {x.event > 0 && (
                    <p>
                      {x.eventName} ·{" "}
                      {x.team ? "全队共享 / " + x.team : "个人独享"}
                    </p>
                  )}
                  {running && (
                    <div className="mineBar">
                      <strong className={left <= 300 ? "urgent" : ""}>
                        <Clock3 size={16} />
                        {clock(left)}
                      </strong>
                      <small>已续期 {x.renewals}/2 次</small>
                    </div>
                  )}
                  {x.position && (
                    <p>
                      排队第 {x.position} 位 · {x.queueNote || "正式比赛优先"}
                    </p>
                  )}
                  <div className="mineActions">
                    {running && data?.online && (
                      <a
                        className="green"
                        target="_blank"
                        rel="noopener noreferrer"
                        href={"#/room/" + x.id}
                      >
                        进入环境 <ExternalLink size={14} />
                      </a>
                    )}
                    <a
                      target="_blank"
                      rel="noopener noreferrer"
                      href={
                        x.event
                          ? "#/events/" + x.event + "/task/" + x.task
                          : "#/practice/" + x.task
                      }
                    >
                      返回原题 ↗
                    </a>
                    {running && (
                      <button
                        disabled={busy || !data?.online || x.renewals >= 2}
                        onClick={() => act(x, "renew")}
                      >
                        续期 15 分钟
                      </button>
                    )}
                    {x.status !== "closing" && (
                      <button
                        className="danger"
                        disabled={busy}
                        onClick={() => act(x, "close")}
                      >
                        {x.status === "queued" ? "取消排队" : "关闭环境"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
