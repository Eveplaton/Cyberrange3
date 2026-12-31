import { useState } from "react";
import {
  AlertTriangle,
  CircleCheck,
  CircleX,
  RefreshCw,
  Clock3,
  Pause,
  Play,
  Eye,
} from "lucide-react";
import { api, type Game, type Open } from "./api";
import { useData } from "./Training";

type Check = { name: string; message: string; state: "warn" | "block" | "ok" };
type Readiness = { now: number; items: Check[] };
type Props = { g: Game; open: Open; refresh: () => Promise<void> };

export function Preflight({ g, open }: Pick<Props, "g" | "open">) {
  const { data, error, reload } = useData<Readiness>(
    "events/" + g.id + "/readiness",
    15000,
  );
  const [preview, show] = useState(false);
  const items = data?.items ?? [];
  const blocked = items.filter((i) => i.state === "block").length;
  const warnings = items.filter((i) => i.state === "warn").length;
  return (
    <section className="preflight41 surface pad">
      <div className="between wrap">
        <h2>赛前检查</h2>
        <div className="row">
          {!!g.tasks.length && (
            <button
              type="button"
              className="btn"
              aria-expanded={preview}
              onClick={() => show(!preview)}
            >
              <Eye />
              {preview ? "收起预览" : "预览赛题"}
            </button>
          )}
          <button className="btn" type="button" onClick={reload}>
            <RefreshCw />
            重新检查
          </button>
        </div>
      </div>
      <p role="status">
        {error ||
          (!data
            ? "正在核对赛题与运行环境…"
            : (blocked ? blocked + " 项阻止发布或开赛" : "无阻断项") +
              " · " +
              warnings +
              " 项提醒 · " +
              new Date(data.now * 1000).toLocaleTimeString() +
              " 检查")}
      </p>
      <div className="checks41">
        {items.map(({ name, message, state }) => {
          const Icon =
            state === "warn"
              ? AlertTriangle
              : state === "block"
                ? CircleX
                : CircleCheck;
          return (
            <div key={name} data-level={state}>
              <Icon />
              <div>
                <b>{name}</b>
                <small>{message}</small>
              </div>
            </div>
          );
        })}
      </div>
      {preview && (
        <div className="preview41">
          <p>赛题预览 · 仅查看题面和附件，不能启动环境或提交答案。</p>
          {g.tasks.map(([cat, title, points, , , id]) => (
            <button
              key={id}
              type="button"
              onClick={() => open("题目", String(id))}
            >
              <span className="category" data-category={cat}>
                {cat}
              </span>
              {title}
              <b>{points} pts</b>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

const labels = { pause: "暂停比赛", resume: "恢复比赛", extend: "延长比赛" };
type Action = keyof typeof labels;

export function MatchControl({ g, refresh }: Pick<Props, "g" | "refresh">) {
  const [action, select] = useState<Action>(),
    [message, tell] = useState(""),
    [busy, lock] = useState(false);
  return (
    <section className="surface pad controls41">
      <div className="between wrap">
        <h2>赛程干预</h2>
        <div className="row">
          {g.finish && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                select("extend");
                tell("");
              }}
            >
              <Clock3 />
              延长比赛
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => {
              select(g.pausedAt ? "resume" : "pause");
              tell("");
            }}
          >
            {g.pausedAt ? (
              <>
                <Play />
                恢复比赛
              </>
            ) : (
              <>
                <Pause />
                暂停比赛
              </>
            )}
          </button>
        </div>
      </div>
      {action && (
        <form
          key={action}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const form = new FormData(e.currentTarget);
            lock(true);
            try {
              const result = await api<string>(
                "events/" + g.id + "/" + action,
                {
                  value: form.get("reason"),
                  minutes: Number(form.get("minutes")),
                },
              );
              select(undefined);
              tell(result);
              await refresh();
            } catch (e) {
              tell((e as Error).message);
            } finally {
              lock(false);
            }
          }}
        >
          <p>
            {action === "extend"
              ? "只顺延结束时间，封榜时间不变。"
              : "暂停时停止收题与新环境分配，现有环境仍按原有效期回收。恢复时顺延尚未到达的封榜和结束时间。"}
          </p>
          {action === "extend" && (
            <label>
              加时分钟数
              <input
                type="number"
                required
                min="1"
                max="180"
                name="minutes"
                defaultValue="10"
              />
            </label>
          )}
          <label>
            操作原因 · 将发布为赛事公告
            <input
              required
              maxLength={160}
              name="reason"
              placeholder="例如：机房网络临时维护"
            />
          </label>
          <div className="row">
            <button className="btn primary" disabled={busy}>
              确认{labels[action]}
            </button>
            <button
              type="button"
              disabled={busy}
              className="btn"
              onClick={() => select(undefined)}
            >
              取消
            </button>
          </div>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
