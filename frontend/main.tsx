import { lazy, Suspense } from "react";
import "./work33.css";
import { QuickTools, ToolsLocked } from "./QuickTools";
const Toolbox = lazy(() => import("./Toolbox"));
import { Practice, Lab } from "./Training";
import { Rules } from "./Registrations";
import { Attach, Files, Preview } from "./Library";
import "./suite.css";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import { Home, Brand, Desk } from "./Portal";
import { Schedule, phases, effects } from "./Flow";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { CircleUserRound } from "lucide-react";
import { api, type Access, type Summary, type Game } from "./api";
import { AccountFields } from "./Users";
import { Lobby, Arena } from "./Events";
import "./style.css";
import "./mint.css";
import { ThemeToggle } from "./ThemeToggle";

const accounts: Record<string, string> = {
  修改密码: "password",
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
  发布公告: "notice",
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
function currentPage() {
  const hash = location.hash;
  if (hash === "#/tools") return -5;
  if (hash === "#/practice") return -4;
  if (hash === "#/events") return -2;
  if (hash === "#/mine") return -3;
  if (hash === "#/users") return -1;
  const join = hash.match(/^#\/events\/(\d{1,12})\/join\/([A-Z2-7-]{14})$/);
  if (join) return Number(join[1]);
  const id = hash.match(/^#\/events\/(\d{1,12})$/);
  return id ? Number(id[1]) : 0;
}
function App() {
  const [s, set] = useState<Access>(),
    [list, update] = useState<Summary[]>([]),
    [g, game] = useState<Game>();
  const [page, setPage] = useState(currentPage),
    [modal, show] = useState(""),
    [target, choose] = useState(""),
    [msg, tell] = useState(""),
    [offline, fail] = useState(false),
    [busy, lock] = useState(false);
  function go(id: number) {
    location.hash =
      id > 0
        ? "/events/" + id
        : id === -5
          ? "/tools"
          : id === -4
            ? "/practice"
            : id === -3
              ? "/mine"
              : id === -2
                ? "/events"
                : id === -1
                  ? "/users"
                  : "/";
    setPage(id);
  }
  useEffect(() => {
    function navigate() {
      show("");
      setPage(currentPage());
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const version = useRef(0);
  const lastSync = useRef(0);
  async function refresh() {
    const current = ++version.current;
    try {
      const [a, l, d] = await Promise.all([
        api<Access>("access"),
        api<Summary[]>("events"),
        page > 0 ? api<Game>("events/" + page) : undefined,
      ]);
      if (current !== version.current) return;
      lastSync.current = Date.now();
      set((old) => (JSON.stringify(old) === JSON.stringify(a) ? old : a));
      update((old) => (JSON.stringify(old) === JSON.stringify(l) ? old : l));
      game((old) => (JSON.stringify(old) === JSON.stringify(d) ? old : d));
      fail(false);
    } catch {
      if (current === version.current && page > 0) {
        try {
          const accessible = await api<Summary[]>("events");
          if (
            current === version.current &&
            !accessible.some((x) => x.id === page)
          ) {
            open("");
            game(undefined);
            go(0);
            return;
          }
        } catch {}
      }
      if (current === version.current) fail(true);
    }
  }
  useEffect(() => {
    if (page <= 0) game(undefined);
    if (page > 0 || Date.now() - lastSync.current >= 5000) refresh();
    const poll = () => {
      if (!document.hidden) void refresh();
    };
    const t = setInterval(poll, 5000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      document.removeEventListener("visibilitychange", poll);
      version.current++;
      clearInterval(t);
    };
  }, [page]);
  const [prefill, fill] = useState("");
  useEffect(() => {
    const match = location.hash.match(
      /^#\/events\/(\d{1,12})\/join\/([A-Z2-7-]{14})$/,
    );
    if (!match || !s || !g || g.id !== Number(match[1]) || modal) return;
    if (!s.user) {
      open("登录");
      return;
    }
    history.replaceState(null, "", "#/events/" + g.id);
    if (!g.me && !g.judge && g.canRegister && g.rule.mode === "team") {
      fill(match[2]);
      open("加入队伍");
    }
  }, [s?.user, g, page]);
  function open(action: string, name = "") {
    if (action !== "加入队伍") fill("");
    choose(name);
    tell("");
    show(action === "创建队伍" && !s?.user ? "登录" : action);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const values: Record<string, unknown> = Object.fromEntries(form);
    for (const key of ["start", "freeze", "finish", "until_at"])
      if (form.has(key))
        values[key] = values[key]
          ? new Date(String(values[key])).getTime() / 1000
          : null;
    if (modal === "新建题目" || modal === "编辑题目") {
      values.files = form.getAll("assets");
      values.filenames = form.getAll("filenames");
    }
    lock(true);
    try {
      if (accounts[modal]) {
        await api(
          modal === "修改密码"
            ? "security/password"
            : "access/" + accounts[modal],
          {
            ...values,
            name: target || values.name,
            items: form.getAll("items"),
          },
        );
        await refresh();
        if (modal === "注册") {
          open("登录");
          tell("注册成功，请登录");
          return;
        }
        if (modal === "退出登录" || modal === "修改密码") go(0);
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
            value: ["移出名单", "切换阶段"].includes(modal)
              ? target
              : values.value,
            task: Number(target),
          },
        );
        await refresh();
        if (modal === "题目" && message.includes("有误")) {
          tell(message);
          return;
        }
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
  const locked = list.some(
    (e) => e.team && !e.tools && ["比赛中", "封榜中"].includes(e.phase),
  );
  const manage = s.rights.some(Boolean) || list.some((x) => x.judge);
  const task = g?.tasks.find((q) => q[5] === Number(target));
  const readonly =
    modal === "提示" ||
    (modal === "题目" &&
      (!g ||
        !g.approved ||
        g.judge ||
        g.done.includes(Number(target)) ||
        !["比赛中", "封榜中", "复现中"].includes(g.phase)));
  return (
    <>
      <header>
        <nav>
          <Brand />
          <button className={page === 0 ? "active" : ""} onClick={() => go(0)}>
            首页
          </button>
          <button
            className={page === -4 ? "active" : ""}
            onClick={() => go(-4)}
          >
            题库
          </button>
          <button
            className={page === -2 || page > 0 ? "active" : ""}
            onClick={() => go(-2)}
          >
            比赛大厅
          </button>
          <button
            className={page === -3 ? "active" : ""}
            onClick={() => (s.user ? go(-3) : open("登录"))}
          >
            我的比赛
          </button>
          {manage && (
            <button
              className={page === -1 ? "active" : ""}
              onClick={() => go(-1)}
            >
              管理工作台
            </button>
          )}
          {!locked && (
            <button
              className={page === -5 ? "active" : ""}
              onClick={() => go(-5)}
            >
              工具箱
            </button>
          )}
          <ThemeToggle />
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
        {page === 0 ? (
          <Home s={s} go={go} list={list} open={open} />
        ) : page === -5 ? (
          locked ? (
            <div className="panel">当前参赛规则暂停提供内置工具箱。</div>
          ) : (
            <Suspense fallback="工具箱加载中…">
              <Toolbox />
            </Suspense>
          )
        ) : page === -4 ? (
          <ToolsLocked.Provider value={locked}>
            <Practice key={s.user} user={s.user} open={open} />
          </ToolsLocked.Provider>
        ) : page === -1 && manage ? (
          <Desk s={s} list={list} go={go} open={open} />
        ) : page > 0 ? (
          g?.id === page ? (
            <Arena
              key={page + ":" + s.user + ":" + g.judge}
              user={s.user}
              bank={!!s.rights[3]}
              refresh={refresh}
              g={g}
              open={open}
              back={() => go(-2)}
            />
          ) : (
            "正在加载赛事…"
          )
        ) : (
          <Lobby
            key={page}
            mine={page === -3}
            list={page === -3 ? list.filter((x) => x.team) : list}
            enter={go}
            canCreate={s.rights[2]}
            open={open}
          />
        )}
      </main>
      <footer>
        <Brand />
        <small>CYBERRANGE　 /　 校园网络安全竞赛平台</small>
      </footer>
      {modal && (
        <div className={modal === "题目" ? "shade drawer" : "shade"}>
          <form key={modal} onSubmit={submit} role="dialog">
            <button
              type="button"
              disabled={busy}
              className="close"
              onClick={() => open("")}
            >
              ×
            </button>
            {["登录", "注册"].includes(modal) && (
              <div className="authArt">
                <img src="/crystal.png" alt="" />
                <Brand />
              </div>
            )}
            {modal === "题目" && (
              <span>
                {task?.[0]} <b>{task?.[2]} pts</b>
              </span>
            )}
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
                  placeholder="赛事简介与参赛规则（选填）"
                />
                {(modal === "创建赛事" || g?.phase === "草稿") && (
                  <Rules g={modal === "编辑赛事" ? g : undefined} />
                )}
                {(modal === "创建赛事" ||
                  ["草稿", "报名中"].includes(g?.phase || "")) && (
                  <Schedule g={modal === "编辑赛事" ? g : undefined} />
                )}
                {modal === "创建赛事" && (
                  <p>保存后进入私有草稿，添加题目并发布后选手才能报名。</p>
                )}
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
                <Attach
                  initial={target ? g?.materials[Number(target)] : []}
                  event={g?.id}
                />
                {target && g?.labs[Number(target)] ? (
                  <p>Docker 教学题 · 由应用判定答案</p>
                ) : (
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
                )}
              </>
            ) : modal === "发布公告" ? (
              <textarea
                name="value"
                required
                maxLength={500}
                placeholder="填写本场比赛公告"
              />
            ) : modal === "移出名单" ? (
              <p>确认将 {target} 移出本场比赛？</p>
            ) : modal === "切换阶段" ? (
              <>
                <h3>{phases[target]}</h3>
                <p>{effects[target]}</p>
                <input type="hidden" name="value" value={target} />
              </>
            ) : modal === "题目" && task ? (
              <>
                {!locked && <QuickTools />}
                <Preview text={task[3] || "开赛后解锁题目"} />
                <Files event={g?.id} files={g?.materials[task[5]]} />
                {task[4] && <pre>{task[4]}</pre>}
                {g?.labs[task[5]] && !readonly && (
                  <Lab
                    key={g.id + "-" + task[5]}
                    event={g.id}
                    task={task[5]}
                    kind={g.labs[task[5]]}
                  />
                )}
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
                    defaultValue={modal === "加入队伍" ? prefill : ""}
                    placeholder={modal === "创建队伍" ? "队名" : "本场队伍码"}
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
                  : modal === "题目"
                    ? g?.phase === "复现中"
                      ? "提交练习"
                      : "提交答案"
                    : modal === "创建赛事"
                      ? "保存草稿"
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
import { Room } from "./Room";
const root = createRoot(document.getElementById("root")!);
let lastRoom = "";
function route() {
  const id = location.hash.match(/^#\/room\/([0-9]{1,16})$/)?.[1] || "";
  if (!id && lastRoom) {
    location.reload();
    return;
  }
  lastRoom = id;
  root.render(id ? <Room id={id} key={id} /> : <App />);
}
route();
window.addEventListener("hashchange", route);
