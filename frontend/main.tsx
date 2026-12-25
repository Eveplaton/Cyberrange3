import { useEffect, useState, useRef, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Layers, CircleUserRound } from "lucide-react";
import { api, type Access, type Summary, type Game } from "./api";
import { Users, AccountFields } from "./Users";
import { Lobby, Arena } from "./Events";
import "./style.css";

const accounts: Record<string, string> = {
  登录: "login",
  注册: "register",
  退出登录: "logout",
  新建账号: "add",
  新建角色: "role",
  分配角色: "assign",
  停用账号: "toggle",
  启用账号: "toggle",
};
const actions: Record<string, string> = {
  切换阶段: "phase",
  新建题目: "add-question",
  编辑题目: "edit-question",
  删除题目: "delete-question",
  编辑赛事: "edit",
  创建队伍: "create",
  加入队伍: "join",
  题目: "submit",
  移出名单: "remove",
};
function App() {
  const [s, set] = useState<Access>(),
    [list, update] = useState<Summary[]>([]),
    [g, game] = useState<Game>();
  const [page, go] = useState(0),
    [modal, show] = useState(""),
    [target, choose] = useState(""),
    [msg, tell] = useState(""),
    [offline, fail] = useState(false),
    [busy, lock] = useState(false);
  const version = useRef(0);
  async function refresh() {
    const current = ++version.current;
    try {
      const [a, l, d] = await Promise.all([
        api<Access>("access"),
        api<Summary[]>("events"),
        page > 0 ? api<Game>("events/" + page) : undefined,
      ]);
      if (current !== version.current) return;
      set(a);
      update(l);
      game(d);
      fail(false);
    } catch {
      if (current === version.current) fail(true);
    }
  }
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => {
      version.current++;
      clearInterval(t);
    };
  }, [page]);
  function open(action: string, name = "") {
    choose(name);
    tell("");
    show(action === "创建队伍" && !s?.user ? "登录" : action);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const values = Object.fromEntries(form);
    lock(true);
    try {
      if (accounts[modal]) {
        await api("access/" + accounts[modal], {
          ...values,
          name: target || values.name,
          items: form.getAll("items"),
        });
        await refresh();
        if (modal === "注册") {
          open("登录");
          tell("注册成功，请登录");
          return;
        }
        if (modal === "退出登录") go(0);
        open("");
      } else if (modal === "创建赛事") {
        const id = await api<number>("events", values);
        open("");
        go(id);
      } else {
        const message = await api<string>(
          "events/" + page + "/" + actions[modal],
          {
            ...values,
            value: modal === "移出名单" ? target : values.value,
            task: Number(target),
          },
        );
        await refresh();
        open("提示");
        tell(message);
      }
    } catch (err) {
      tell(String(err instanceof Error ? err.message : err));
    } finally {
      lock(false);
    }
  }
  if (!s)
    return (
      <main>
        {offline ? "连接失败，请检查 8000 端口的后端服务" : "正在加载…"}
      </main>
    );
  const manage = s.rights[0] || s.rights[1];
  const task = g?.tasks.find((q) => q[5] === Number(target));
  const readonly =
    modal === "提示" ||
    (modal === "题目" &&
      (!g ||
        !g.me ||
        g.done.includes(Number(target)) ||
        !["比赛中", "封榜中", "复现中"].includes(g.phase)));
  return (
    <>
      <header>
        <nav>
          <strong>
            <Layers /> Cyberrange
          </strong>
          <button className={page >= 0 ? "active" : ""} onClick={() => go(0)}>
            比赛大厅
          </button>
          {manage && (
            <button
              className={page === -1 ? "active" : ""}
              onClick={() => go(-1)}
            >
              权限后台
            </button>
          )}
          <button
            className="right"
            onClick={() => open(s.user ? "退出登录" : "登录", s.user || "")}
          >
            <CircleUserRound size={18} />
            {s.user || "登录 / 注册"}
          </button>
        </nav>
      </header>
      <main>
        {offline && <p>连接中断，显示上次同步的数据</p>}
        {page === -1 && manage ? (
          <>
            {s.rights[2] && (
              <button className="green" onClick={() => open("创建赛事")}>
                ＋ 创建赛事
              </button>
            )}
            <Users s={s} open={open} />
          </>
        ) : page > 0 ? (
          g?.id === page ? (
            <Arena key={page} g={g} open={open} back={() => go(0)} />
          ) : (
            "正在加载赛事…"
          )
        ) : (
          <Lobby list={list} enter={go} canCreate={s.rights[2]} open={open} />
        )}
      </main>
      {modal && (
        <div className="shade">
          <form key={modal} onSubmit={submit} role="dialog">
            <button
              type="button"
              disabled={busy}
              className="close"
              onClick={() => open("")}
            >
              ×
            </button>
            <h2>{modal === "题目" ? task?.[1] : modal}</h2>
            {accounts[modal] ? (
              <AccountFields action={modal} target={target} s={s} open={open} />
            ) : modal === "创建赛事" || modal === "编辑赛事" ? (
              <>
                <input
                  name="title"
                  required
                  maxLength={48}
                  defaultValue={modal === "编辑赛事" ? g?.title : ""}
                  placeholder="赛事名称"
                />
                <textarea
                  name="description"
                  maxLength={500}
                  defaultValue={modal === "编辑赛事" ? g?.description : ""}
                  placeholder="赛事简介（选填）"
                />
              </>
            ) : modal === "删除题目" ? (
              <p>确认从本场比赛删除「{task?.[1]}」？</p>
            ) : modal === "新建题目" || modal === "编辑题目" ? (
              <>
                <input
                  name="title"
                  required
                  placeholder="题目名称"
                  maxLength={100}
                  defaultValue={target ? task?.[1] : ""}
                />
                <input
                  name="category"
                  required
                  placeholder="分类，例如日志分析"
                  maxLength={32}
                  defaultValue={target ? task?.[0] : ""}
                />
                <label>
                  分值
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    name="points"
                    required
                    defaultValue={target ? task?.[2] : 100}
                  />
                </label>
                <textarea
                  name="prompt"
                  required
                  maxLength={5000}
                  placeholder="题目描述和作答要求"
                  defaultValue={target ? task?.[3] : ""}
                />
                <textarea
                  name="sample"
                  maxLength={5000}
                  placeholder="示例或材料（选填）"
                  defaultValue={target ? task?.[4] : ""}
                />
                <input
                  name="answer"
                  required={!target}
                  maxLength={512}
                  autoComplete="off"
                  placeholder={
                    target
                      ? "新答案（留空保留原答案）"
                      : "标准答案（区分大小写）"
                  }
                />
              </>
            ) : modal === "移出名单" ? (
              <p>确认将 {target} 移出本场比赛？</p>
            ) : modal === "切换阶段" ? (
              <>
                <p>当前{g?.phase}，变更不可撤销。</p>
                <select name="value">
                  {g?.options.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </>
            ) : modal === "题目" && task ? (
              <>
                <div style={{ whiteSpace: "pre-wrap" }}>
                  {task[3] || "开赛后解锁题目"}
                </div>
                {task[4] && <pre>{task[4]}</pre>}
                {!readonly && (
                  <input name="value" required placeholder="输入答案" />
                )}
              </>
            ) : (
              modal !== "提示" && (
                <>
                  <input
                    name="value"
                    required
                    placeholder={
                      modal === "创建队伍"
                        ? "队名（个人也可独立建队）"
                        : "本场队伍码"
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      open(modal === "创建队伍" ? "加入队伍" : "创建队伍")
                    }
                  >
                    {modal === "创建队伍"
                      ? "已有队伍码？加入队伍"
                      : "创建新队伍"}
                  </button>
                </>
              )
            )}
            {msg && <p role="status">{msg}</p>}
            {!readonly && (
              <button disabled={busy} className="green">
                {busy
                  ? "处理中…"
                  : modal === "登录" || modal === "注册"
                    ? modal
                    : "确认"}
              </button>
            )}
          </form>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
