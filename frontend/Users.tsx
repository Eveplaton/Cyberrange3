import { Registration } from "./Security";
import { useState } from "react";
import type { Access, Open } from "./api";
export function Users({ s, open }: { s: Access; open: Open }) {
  const [filter, search] = useState("");
  const [accounts, grant] = s.rights;
  return (
    <>
      <h2>
        账号与权限 <small>{s.users.length} 个账号</small>
      </h2>
      <div className="toolbar">
        <input
          aria-label="搜索账号"
          placeholder="搜索用户名"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
        {accounts && (
          <button className="green" onClick={() => open("新建账号")}>
            ＋ 新建账号
          </button>
        )}
        {grant && <button onClick={() => open("新建角色")}>＋ 新建角色</button>}
      </div>
      {s.users
        .filter(([name]) => name.includes(filter))
        .map(([name, active]) => (
          <article key={name}>
            <strong>{name}</strong>
            {active ? "正常" : "已停用"}
            <small>
              {grant &&
                (name === "admin"
                  ? "系统管理员"
                  : s.assigned
                      .filter((x) => x[0] === name)
                      .map((x) => x[1])
                      .join(" · ") || "普通选手")}
            </small>
            <div className="right" />
            {grant && name !== "admin" && (
              <button onClick={() => open("分配角色", name)}>分配角色</button>
            )}
            {accounts && name !== "admin" && name !== s.user && (
              <button
                onClick={() => open(active ? "停用账号" : "启用账号", name)}
              >
                {active ? "停用" : "启用"}
              </button>
            )}
          </article>
        ))}
      {grant && (
        <>
          <h2>角色权限明细</h2>
          {s.roles.map(([role, p]) => (
            <article key={role + p}>
              {role}
              <b>{s.labels[p]}</b>
            </article>
          ))}
        </>
      )}
    </>
  );
}
export function AccountFields({
  action,
  target,
  s,
  open,
}: {
  action: string;
  target: string;
  s: Access;
  open: Open;
}) {
  if (action === "修改密码")
    return (
      <>
        <input
          type="password"
          required
          name="password"
          autoComplete="current-password"
          placeholder="当前密码"
        />
        <input
          type="password"
          required
          minLength={10}
          maxLength={128}
          name="value"
          autoComplete="new-password"
          placeholder="新密码（10–128 位）"
        />
        {s.user === "admin" && (
          <input name="otp" placeholder="如已绑定，请填写动态码" />
        )}
        <p>保存后，所有设备都需要重新登录。</p>
      </>
    );
  if (action === "退出登录")
    return (
      <>
        <p>确认退出登录 {target}？</p>
        <button type="button" onClick={() => open("修改密码")}>
          修改密码
        </button>
      </>
    );
  if (action === "停用账号" || action === "启用账号")
    return (
      <p>
        确认{action} {target}？
      </p>
    );
  const assign = action === "分配角色";
  const role = action === "新建角色";
  const choices = role
    ? Object.entries(s.labels)
    : Array.from(new Set(s.roles.map((x) => x[0])), (x) => [x, x]);
  return (
    <>
      {assign ? (
        <p>{target} · 取消全部勾选即可撤销角色</p>
      ) : (
        <input
          required
          name="name"
          placeholder={role ? "角色名称" : "用户名"}
          autoComplete={role ? "off" : "username"}
        />
      )}
      {role || assign ? (
        choices.map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              name="items"
              value={key}
              defaultChecked={
                assign &&
                s.assigned.some((y) => y[0] === target && y[1] === key)
              }
            />
            {label}
          </label>
        ))
      ) : (
        <input
          type="password"
          name="password"
          required
          placeholder="密码（至少 10 位）"
          autoComplete={action === "登录" ? "current-password" : "new-password"}
        />
      )}
      {action === "登录" && (
        <input
          name="otp"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="动态码（已绑定验证器时填写）"
        />
      )}
      {action === "注册" && <Registration />}
      {["登录", "注册"].includes(action) && (
        <button
          type="button"
          onClick={() => open(action === "登录" ? "注册" : "登录")}
        >
          {action === "登录" ? "注册选手账号" : "返回登录"}
        </button>
      )}
    </>
  );
}
