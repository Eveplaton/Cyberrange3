import { useState } from "react";
import { api, localTime, type Game, type ArenaProps, type Open } from "./api";

export function Rules({ g }: { g?: Game }) {
  const rule = g?.rule;
  const [solo, select] = useState(rule?.mode === "solo");
  return (
    <fieldset className="rules">
      <legend>参赛与评审规则</legend>
      <label>
        赛制
        <select
          name="mode"
          value={solo ? "solo" : "team"}
          onChange={(e) => select(e.target.value === "solo")}
        >
          <option value="team">团队赛</option>
          <option value="solo">个人赛</option>
        </select>
      </label>
      <label>
        报名
        <select
          name="review"
          defaultValue={rule?.manual === 0 ? "auto" : "manual"}
        >
          <option value="manual">管理员审核</option>
          <option value="auto">自动通过</option>
        </select>
      </label>
      {!solo && (
        <>
          <label>
            最少队员
            <input
              type="number"
              required
              name="minimum"
              min="1"
              max="50"
              defaultValue={rule?.minimum ?? 2}
            />
          </label>
          <label>
            最多队员
            <input
              type="number"
              required
              name="maximum"
              min="1"
              max="50"
              defaultValue={rule?.maximum ?? 4}
            />
          </label>
        </>
      )}
      <label>
        总人数上限
        <input
          type="number"
          required
          name="capacity"
          min="1"
          max="50"
          defaultValue={rule?.capacity ?? 48}
        />
      </label>
      <label>
        报告时限（小时）
        <input
          type="number"
          name="hours"
          required
          min={1}
          max={720}
          defaultValue={rule?.hours ?? 24}
        />
      </label>
      <label className="wide">
        报名截止（可选）
        <input
          type="datetime-local"
          name="until_at"
          defaultValue={rule?.until_at ? localTime(rule.until_at) : ""}
        />
      </label>
      <label className="wide">
        <input type="checkbox" name="late" defaultChecked={!!rule?.late} />
        允许开赛后报名，最晚到封榜前
      </label>
    </fieldset>
  );
}

function exportRoster(g: Game) {
  const rows = g.entries.flatMap((t) =>
    t.people.map((p) =>
      [t.name, p, t.captain, t.status]
        .map((s) => (s.startsWith("-") ? "'" + s : s))
        .join(","),
    ),
  );
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + ["参赛单位,账号,负责人,状态", ...rows].join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = g.title + "-报名.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Registration({
  g,
  refresh,
  open,
  user,
}: { open: Open; user: string | null } & ArenaProps) {
  const [msg, tell] = useState(""),
    [selected, pick] = useState<string[]>([]),
    [reject, choose] = useState(""),
    [note, write] = useState(""),
    [busy, set] = useState(false);
  const solo = g.rule.mode === "solo",
    mine = g.entries.find((t) => t.name === g.me);
  async function change(op: string, value = "", names: string[] = []) {
    set(true);
    try {
      const res = await api<string>("events/" + g.id + "/" + op, {
        value,
        names,
      });
      await refresh();
      tell(res);
      pick([]);
      choose("");
      write("");
    } catch (e) {
      tell((e as Error).message);
    } finally {
      set(false);
    }
  }
  const status = (
    <div className="feedback" role="status">
      {msg}
    </div>
  );
  if (g.judge) {
    const pending = g.entries.filter((t) => t.status === "待审核");
    const review = ["比赛中", "报名中"].includes(g.phase);
    return (
      <div className="panel entry">
        {!!g.rule.legacy && (
          <small>旧版赛事 · 报名自动通过，报名期间可继续邀请队员</small>
        )}
        <div className="toolbar">
          <h2>
            报名审核 · {g.roster.length} / {g.rule.capacity} 人
          </h2>
          <button className="right" onClick={() => exportRoster(g)}>
            导出名单
          </button>
        </div>
        {review && pending.length > 0 && (
          <div className="toolbar">
            <button
              onClick={() =>
                pick(selected.length ? [] : pending.map((x) => x.name))
              }
            >
              {selected.length ? "清空" : "全选待审核"}
            </button>
            <button
              className="green"
              disabled={busy || !selected.length}
              onClick={() => change("approve", "", selected)}
            >
              批量通过 ({selected.length})
            </button>
          </div>
        )}
        {status}
        {!g.entries.length && <p>还没有报名记录</p>}
        {g.entries.map((t) => (
          <article key={t.name}>
            {review && t.status === "待审核" && (
              <label>
                <input
                  type="checkbox"
                  aria-label={"选择" + t.name}
                  checked={selected.includes(t.name)}
                  onChange={(e) =>
                    pick(
                      e.target.checked
                        ? [...selected, t.name]
                        : selected.filter((n) => n !== t.name),
                    )
                  }
                />
              </label>
            )}
            <strong>{t.name}</strong>
            <b>{t.status}</b>
            {!solo && (
              <small>
                队长 {t.captain} · {t.people.length} 人
              </small>
            )}
            {review && t.status === "待审核" && (
              <>
                <button
                  className="green"
                  disabled={busy}
                  onClick={() => change("approve", "", [t.name])}
                >
                  通过
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    choose(t.name);
                    write("");
                  }}
                >
                  驳回
                </button>
              </>
            )}
            {reject === t.name && (
              <div className="wide">
                <input
                  placeholder="驳回原因"
                  maxLength={500}
                  value={note}
                  onChange={(e) => write(e.target.value)}
                />
                <button
                  disabled={!note.trim() || busy}
                  onClick={() => change("reject", note, [t.name])}
                >
                  确认驳回
                </button>
              </div>
            )}
            {t.note && <p>{t.note}</p>}
            <details className="wide">
              <summary>查看名单</summary>
              {t.people.map((u) => (
                <span key={u}>
                  {u}
                  {g.phase === "报名中" && (
                    <button onClick={() => open("移出名单", u)}>移除</button>
                  )}
                </span>
              ))}
            </details>
          </article>
        ))}
      </div>
    );
  }
  const editable = mine && ["待提交", "已驳回"].includes(mine.status);
  return (
    <div className="panel entry">
      {!!g.rule.legacy && (
        <small>旧版赛事 · 报名自动通过，报名期间可继续邀请队员</small>
      )}
      <div className="toolbar">
        <h2>
          {solo
            ? "个人赛"
            : "团队赛 · " + g.rule.minimum + "–" + g.rule.maximum + " 人"}
        </h2>
        <small>
          {g.rule.manual ? "人工审核" : "自动通过"} · 限 {g.rule.capacity} 人{" "}
          {g.rule.until_at
            ? " · 截止 " + new Date(g.rule.until_at * 1000).toLocaleString()
            : g.rule.late
              ? " · 允许中途报名"
              : " · 开赛截止"}
        </small>
      </div>
      {mine ? (
        <>
          <div className="toolbar">
            <strong>{mine.name}</strong>
            <b>{mine.status}</b>
            {!solo && (
              <small>
                队长 {mine.captain} · {mine.people.join("、")}
              </small>
            )}
          </div>
          {mine.note && <p>驳回原因 · {mine.note}</p>}
          {g.canRegister && (
            <div className="toolbar">
              {editable && g.captain && (
                <button
                  className="green"
                  disabled={busy || mine.people.length < g.rule.minimum}
                  onClick={() => change("apply")}
                >
                  {mine.status === "已驳回" ? "重新提交" : "提交报名"}
                </button>
              )}
              {editable && mine.people.length < g.rule.minimum && (
                <small>还需 {g.rule.minimum - mine.people.length} 名队员</small>
              )}
              {editable && !g.captain && <small>请等待队长提交报名</small>}
              {editable &&
                g.captain &&
                mine.people
                  .filter((n) => n !== user)
                  .map((n) => (
                    <button
                      key={n}
                      onClick={() =>
                        confirm("移除 " + n + "？") && change("leave", n)
                      }
                    >
                      移除 {n}
                    </button>
                  ))}
              {editable && (
                <button
                  onClick={() => confirm("退出当前报名？") && change("leave")}
                >
                  {solo ? "取消报名" : "退出队伍"}
                </button>
              )}
              {!g.rule.legacy &&
                !editable &&
                g.captain &&
                g.phase === "报名中" && (
                  <button
                    onClick={() =>
                      confirm("撤回后需要重新提交报名，确认撤回？") &&
                      change("withdraw")
                    }
                  >
                    撤回报名
                  </button>
                )}
            </div>
          )}
        </>
      ) : g.canRegister ? (
        <button
          disabled={busy}
          className="green"
          onClick={() =>
            !user ? open("登录") : solo ? change("solo") : open("创建队伍")
          }
        >
          报名参赛
        </button>
      ) : (
        <p>报名已截止</p>
      )}
      {status}
    </div>
  );
}
