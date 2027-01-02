import { useEffect, useContext, useState } from "react";
import { Sparkles, ArrowRight, Server } from "lucide-react";
import { api } from "./api";
import "./design/coach.css";

import { PracticeScope } from "./Companion";
type Tip = {
  hint: string;
  advice: string | null;
  source: string;
  stage: string;
};
export function Coach({ id, version }: { id: number; version: number }) {
  const setLesson = useContext(PracticeScope);
  useEffect(() => {
    setLesson({ item: id, version });
    return () => setLesson(undefined);
  }, [id, version, setLesson]);
  const [tip, show] = useState<Tip>(),
    [step, choose] = useState(0),
    [busy, lock] = useState(false),
    [error, tell] = useState("");
  async function ask(level: number, ai = false) {
    if (busy) return;
    lock(true);
    choose(level);
    tell("");
    if (!ai) show(undefined);
    try {
      show(
        await api<Tip>("practice/" + id + "/coach", {
          version,
          step: level,
          ai,
        }),
      );
    } catch (e) {
      show(undefined);
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="coach50">
      <h3>
        <Sparkles size={18} />
        分步提示
      </h3>
      <p>先试着自己解题，再选择需要的提示。</p>
      <div className="coachSteps">
        {["读懂题意", "梳理思路", "检查结果"].map((t, i) => (
          <button
            key={t}
            disabled={busy}
            aria-pressed={step === i + 1}
            type="button"
            onClick={() => ask(i + 1)}
          >
            {i + 1} · {t}
          </button>
        ))}
      </div>
      {tip && (
        <div className="coachHint">
          <small>
            {tip.stage} · {tip.source}
          </small>
          <p>{tip.hint}</p>
          {tip.advice && <p>{tip.advice}</p>}
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => ask(step, true)}
          >
            <Sparkles size={15} />
            本地 AI 讲解
          </button>
          <small>仅发送预设的练习类型、难度、提示和尝试阶段。</small>
        </div>
      )}
      <div role="status">{busy ? "正在准备提示，可继续作答…" : error}</div>
    </div>
  );
}

type Choice = { id: number; reason: string };
export function Suggested({
  tasks,
  items,
}: {
  tasks: { id: number; title: string; category: string; difficulty: string }[];
  items: Choice[];
}) {
  if (!items.length) return null;
  return (
    <section className="suggest50">
      <div className="growHead">
        <h2>
          <Sparkles />
          为你推荐
        </h2>
        <small>根据未完成练习、收藏与各方向进度选择</small>
      </div>
      <div>
        {items.map((x) => {
          const task = tasks.find((t) => t.id === x.id);
          return (
            task && (
              <a key={x.id} href={"#/practice/" + x.id}>
                <span>
                  {task.category} · {task.difficulty}
                </span>
                <b>{task.title}</b>
                <small>
                  {x.reason}
                  <ArrowRight size={16} />
                </small>
              </a>
            )
          );
        })}
      </div>
    </section>
  );
}

export type NodeStatus = {
  name: string;
  online: number;
  drain: number;
  capacity: number;
  occupied: number;
};
export function Nodes({
  nodes,
  limit,
  busy,
  allow,
  toggle,
}: {
  nodes: NodeStatus[];
  limit: number;
  busy: boolean;
  allow: boolean;
  toggle: (n: NodeStatus) => void;
}) {
  return (
    <section className="box34 nodes50">
      <h3>
        <Server size={18} />
        调度节点
      </h3>
      <p>全部节点共享 {limit} 个名额。暂停接单后，已有环境仍会按时回收。</p>
      {!nodes.length && <small>等待 Worker 注册节点</small>}
      {nodes.map((n) => (
        <div className="node50" key={n.name}>
          <b>{n.name === "local" ? "主节点" : n.name}</b>
          <span className={n.online && !n.drain ? "ready34" : "bad34"}>
            {!n.online ? "离线" : n.drain ? "暂停接单" : "在线"}
          </span>
          <progress max={n.capacity} value={n.occupied} />
          <small>
            {n.occupied} / {n.capacity} 席
          </small>
          {allow && n.name !== "local" && (
            <button type="button" disabled={busy} onClick={() => toggle(n)}>
              {n.drain ? "恢复接单" : "暂停接单"}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
