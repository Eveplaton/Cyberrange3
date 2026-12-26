import { useEffect, useState } from "react";
import { api } from "./api";
import "./security.css";

export function Registration() {
  const [q, set] = useState<{ id?: string; text?: string; mode: string }>();
  const refresh = () =>
    api<NonNullable<typeof q>>("security/challenge")
      .then(set)
      .catch(() => set(undefined));
  useEffect(() => {
    void refresh();
  }, []);
  if (!q)
    return (
      <button type="button" onClick={refresh}>
        重新加载注册验证
      </button>
    );
  if (q.mode === "closed") return <p>管理员已暂停注册</p>;
  return (
    <>
      {q.mode === "invite" && (
        <input required name="invite" placeholder="请输入邀请码" />
      )}
      {q.id && (
        <div className="verify32">
          <input type="hidden" name="challenge" value={q.id} />
          <input
            key={q.id}
            required
            name="answer"
            inputMode="numeric"
            placeholder={q.text + " = ?"}
          />
          <button type="button" onClick={refresh}>
            换一题
          </button>
        </div>
      )}
    </>
  );
}
type State = {
  mode: string;
  otp: boolean;
  peer: string;
  backup: number;
  sessions: [string, number, number][];
  blocked: [string][];
  active: number;
  alerts: [string, number, string][];
};
const date = (t: number) =>
  new Date(t * 1000).toLocaleString("zh-CN", { hour12: false });
export function Security() {
  const [d, set] = useState<State>(),
    [msg, show] = useState(""),
    [key, bind] = useState(""),
    [busy, lock] = useState(false);
  const load = () =>
    api<State>("security/overview")
      .then(set)
      .catch((e) => show(e.message));
  useEffect(() => {
    void load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, []);
  async function act(action: string, value = "", fields = {}) {
    if (busy) return;
    if (
      ["revoke", "block", "mode", "disable"].includes(action) &&
      !confirm(
        action === "mode"
          ? "确认更改注册策略？邀请模式会生成新邀请码，原码失效。"
          : "确认执行此操作？",
      )
    )
      return;
    lock(true);
    try {
      const result = await api<string>("security/" + action, {
        value,
        ...fields,
      });
      if (action === "setup") bind(result);
      if (["disable", "enable"].includes(action)) bind("");
      show(
        action === "mode" && result
          ? "请保存邀请码（仅显示一次） " + result
          : "已更新",
      );
      await load();
    } catch (e) {
      show((e as Error).message);
    } finally {
      lock(false);
    }
  }
  if (!d) return <p>{msg || "加载安全状态…"}</p>;
  return (
    <div className="safe32">
      <div className="head32">
        每 30 秒自动更新 <button onClick={load}>刷新</button>
      </div>
      <div className="tiles32">
        {[
          ["持有有效会话的账号", d.sessions.length],
          ["近 24 小时异常来源", d.alerts.length],
          ["运行中容器", d.active],
          ["管理员动态码", d.otp ? "已启用" : "待绑定"],
        ].map(([label, n]) => (
          <div className="card32" key={label}>
            <small>{label}</small>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      {msg && (
        <p role="status">
          {msg} <button onClick={() => show("")}>关闭</button>
        </p>
      )}
      <div className="card32">
        <h3>注册策略</h3>
        {Object.entries({
          open: "开放注册",
          invite: "邀请码注册",
          closed: "暂停注册",
        }).map(([v, t]) => (
          <button
            aria-pressed={v === d.mode}
            key={v}
            onClick={() => act("mode", v)}
          >
            {t}
            {v === d.mode && v === "invite" ? " · 重新生成" : ""}
          </button>
        ))}
        <p>同一账号在 5 分钟内登录失败 6 次后暂时限制登录。</p>
      </div>
      <div className="card32">
        <h3>管理员双因素认证</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            void act(
              d.otp ? "disable" : key ? "enable" : "setup",
              "",
              Object.fromEntries(new FormData(f)),
            );
            f.reset();
          }}
        >
          {key && (
            <p>
              在验证器中添加基于时间的账号，输入密钥 {key}。请在 5
              分钟内再次输入密码及动态码。
            </p>
          )}
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            placeholder="当前管理员密码"
          />
          {(d.otp || key) && (
            <input
              name="otp"
              required
              pattern="[0-9]{6}"
              placeholder="6 位动态码"
            />
          )}
          <button disabled={busy}>
            {d.otp ? "解除绑定" : key ? "确认绑定" : "生成绑定密钥"}
          </button>
        </form>
      </div>
      <div className="card32">
        <h3>有效会话 · 按账号汇总</h3>
        {d.sessions.map(([name, n, t]) => (
          <div className="line32" key={name}>
            <b>{name}</b>
            <span>
              {n} 个会话 · 最晚到期 {date(t)}
            </span>
            <button onClick={() => act("revoke", name)}>
              {name === "admin" ? "下线其他设备" : "强制下线"}
            </button>
          </div>
        ))}
      </div>
      <div className="card32">
        <h3>近 24 小时异常来源 · 最多显示 30 项</h3>
        <p>
          登录失败、权限拒绝和应用限流，按 IP
          汇总。校园网可能共享出口，请谨慎操作。
        </p>
        {!d.alerts.length && <small>暂无异常记录</small>}
        {d.alerts.slice(0, 30).map(([ip, n, t]) => (
          <div className="line32" key={ip}>
            <b>{ip || "未知"}</b>
            <span>
              {n} 次 · {t} UTC
            </span>
            {ip && ip !== d.peer && (
              <button onClick={() => act("block", ip)}>限制 API 1 小时</button>
            )}
          </div>
        ))}
        {d.blocked.map(([ip]) => (
          <div className="line32" key={ip}>
            <b>{ip}</b>
            <button onClick={() => act("allow", ip)}>解除限制</button>
          </div>
        ))}
      </div>
      <div className="card32">
        <h3>数据备份</h3>
        {d.backup
          ? date(d.backup) + " · 最近一次数据库恢复校验通过"
          : "尚无恢复校验记录"}
        <p>备份归档和恢复操作仅限服务器运维人员。</p>
      </div>
    </div>
  );
}
