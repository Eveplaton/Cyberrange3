import { Companion, PracticeScope, type Lesson } from "./Companion";
import { MyLabs } from "./MyLabs";
import { lazy, Suspense } from "react";
import "./work33.css";
import { QuickTools, ToolsLocked } from "./QuickTools";
const Wagner = lazy(() => import("./Wagner"));
const Toolbox = lazy(() => import("./Toolbox"));
import { Practice, Lab } from "./Training";
import { Rules } from "./Registrations";
import { Attach, Files, Preview } from "./Library";
import "./suite.css";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import { Desk } from "./Portal";
import { Growth } from "./Growth";
import { Home } from "./Home";
import { Brand } from "./components/navigation/Brand";
import { LogOut, LogIn, Wrench, Sparkles } from "lucide-react";

import {
  House,
  BookOpen,
  Trophy,
  Box,
  CircleUserRound,
  PanelsTopLeft,
  ChevronDown,
} from "lucide-react";
import type { List } from "./MyLabs";
import { useCallback } from "react";
import { Schedule, phases, effects } from "./Flow";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { createRoot } from "react-dom/client";

import { api, type Access, type Summary, type Game } from "./api";
import { AccountFields } from "./Users";
import { Lobby, Arena } from "./Events";
import { ThemeToggle } from "./ThemeToggle";
import "./design/layout.css";
import "./design/pages.css";
import "./design/platform.css";
import "./design/arrival.css";
import "./design/competition.css";
import { watchLive } from "./live";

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
  if (/^#\/wagner(?:\/[a-f0-9]{32})?$/.test(hash)) return -7;
  if (hash === "#/growth") return -6;
  if (hash === "#/tools") return -5;
  if (/^#\/practice\/\d+$/.test(hash)) return -4;
  const direct = hash.match(/^#\/events\/(\d+)\/task\/(\d+)$/);
  if (direct) return Number(direct[1]);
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
  const [lesson, setLesson] = useState<Lesson>();
  const [profile, menu] = useState<false | HTMLButtonElement>(false),
    popup = useRef<HTMLDivElement>(null),
    [feed, received] = useState<{ user: string | null; labs?: List }>();

  const [s, set] = useState<Access>(),
    [list, update] = useState<Summary[]>([]),
    [g, game] = useState<Game>();
  const [page, setPage] = useState(currentPage),
    [modal, show] = useState(""),
    [target, choose] = useState(""),
    [msg, tell] = useState(""),
    [offline, fail] = useState(false),
    [busy, lock] = useState(false);
  useEffect(() => {
    if (!profile) return;
    const panel = popup.current!;
    function outside(e: Event) {
      if (
        !panel.contains(e.target as Node) &&
        !(profile as HTMLButtonElement).contains(e.target as Node)
      )
        menu(false);
    }
    const trigger = profile;
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") {
        menu(false);
        trigger.focus();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const rows = Array.from(panel.querySelectorAll("button"));
        const index = rows.indexOf(document.activeElement as HTMLButtonElement);
        rows[
          (index + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length
        ]?.focus();
      }
    }
    function dismiss() {
      menu(false);
    }
    panel.querySelector("button")?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", keys);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", keys);
      window.removeEventListener("resize", dismiss);
    };
  }, [profile]);
  function go(id: number) {
    location.hash =
      id > 0
        ? "/events/" + id
        : id === -7
          ? "/wagner"
          : id === -6
            ? "/growth"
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
      menu(false);
      show("");
      setPage(currentPage());
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const version = useRef(0);
  const lastSync = useRef(0);
  const [connected, setConnected] = useState(false);
  const detailVersion = useRef(0);
  async function refresh() {
    const current = ++version.current;
    const detail = ++detailVersion.current;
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
      if (detail === detailVersion.current)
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
    return () => {
      version.current++;
      detailVersion.current++;
    };
  }, [page]);
  const fastLane =
    connected &&
    (page <= 0 || ["报名中", "比赛中", "封榜中"].includes(g?.phase ?? ""));
  useEffect(() => {
    const poll = () => {
      if (
        !document.hidden &&
        Date.now() - lastSync.current >= (fastLane ? 23500 : 4300)
      )
        void refresh();
    };
    const timer = setInterval(poll, 5000);
    if (!s?.user) document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [fastLane, s?.user, page]);
  useEffect(() => {
    if (!s?.user) return;
    let timer: number | undefined;
    function changed() {
      if (page <= 0 || timer !== undefined) return;
      // Spread the requests after a broadcast, e.g. at the start of a contest.
      timer = window.setTimeout(async () => {
        timer = undefined;
        const ticket = ++detailVersion.current;
        try {
          const next = await api<Game>("events/" + page);
          if (ticket !== detailVersion.current) return;
          game(next);
          update((old) =>
            old.map((e) =>
              e.id === page
                ? {
                    ...e,
                    phase: next.phase,
                    finish: next.finish,
                    pausedAt: next.pausedAt,
                    hold: next.hold,
                  }
                : e,
            ),
          );
        } catch {
          if (ticket === detailVersion.current) void refresh();
        }
      }, Math.random() * 300);
    }
    const stop = watchLive(Math.max(0, page), changed, refresh, setConnected);
    return () => {
      clearTimeout(timer);
      detailVersion.current++;
      stop();
    };
  }, [page, s?.user]);
  useEffect(() => {
    const match = location.hash.match(/^#\/events\/(\d+)\/task\/(\d+)$/);
    if (!match || !g || Number(match[1]) !== g.id || !s?.user) return;
    history.replaceState(null, "", "#/events/" + g.id);
    if (g.tasks.some((q) => q[5] === Number(match[2]))) open("题目", match[2]);
  }, [g, s?.user]);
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
    if (busy || (modal === "题目" && g?.pausedAt)) return;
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
  const pending = useRef(false);
  pending.current = busy;
  const user = s?.user || null;
  const onLoad = useCallback((labs?: List) => received({ user, labs }), [user]);
  useEffect(() => {
    if (!user) received(undefined);
    menu(false);
  }, [user]);
  useEffect(() => {
    if (!modal) return;
    const el = document.querySelector<HTMLElement>(".shade form");
    if (!el) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        el.querySelectorAll<HTMLElement>(
          "button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary",
        ),
      ).filter((x) => x.getClientRects().length);
    const targets = focusable();
    (targets.find((x) => x.matches("input,textarea")) || targets[0])?.focus({
      preventScroll: true,
    });
    const handle = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape" && !pending.current) {
        show("");
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusable();
      const end = e.shiftKey ? items[0] : items.at(-1);
      if (document.activeElement === end) {
        e.preventDefault();
        (e.shiftKey ? items.at(-1) : items[0])?.focus();
      }
    };
    document.addEventListener("keydown", handle);
    return () => {
      document.removeEventListener("keydown", handle);
      previous?.focus({ preventScroll: true });
    };
  }, [modal]);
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
  const desk = page === -1 && manage;
  const matchLock = list.some(
    (e) =>
      e.registrationStatus === "已通过" &&
      ["比赛中", "封榜中"].includes(e.phase),
  );
  const navItems: [number, string][] = [
    [0, "首页"],
    [-4, "题库"],
    [-2, "比赛大厅"],
    [-3, "我的比赛"],
    ...(!locked ? [[-5, "工具箱"] as [number, string]] : []),
  ];
  const account = s.user ? (
    <button
      className="profile"
      aria-label={s.user}
      title={s.user}
      aria-expanded={!!profile && !profile.closest(".bottom")}
      aria-controls="accountMenu"
      onClick={(e) =>
        menu(profile === e.currentTarget ? false : e.currentTarget)
      }
    >
      <span>{Array.from(s.user)[0].toUpperCase()}</span>
      <ChevronDown />
    </button>
  ) : (
    <button className="btn primary" onClick={() => open("登录")}>
      登录 / 注册
    </button>
  );
  const visit = (id: number) => {
    menu(false);
    if (id === -3 && !s.user) open("登录");
    else go(id);
  };
  return (
    <>
      {!desk && (
        <header>
          <nav className="frame">
            <Brand />
            <div className="links">
              {navItems.map(([id, title]) => (
                <button
                  key={id}
                  aria-current={
                    page === id || (id === -2 && page > 0) ? "page" : undefined
                  }
                  onClick={() => visit(id)}
                >
                  {title}
                </button>
              ))}
            </div>
            <div className="row push">
              {s.user && <MyLabs key={s.user} onLoad={onLoad} />}
              <ThemeToggle />
              {manage && (
                <button
                  className="row adminLink"
                  aria-label="管理工作台"
                  onClick={() => go(-1)}
                >
                  <PanelsTopLeft />
                  管理
                </button>
              )}
              {account}
            </div>
          </nav>
        </header>
      )}
      <PracticeScope.Provider value={setLesson}>
        <main className={desk ? "consolePage" : "frame"}>
          {offline && <p>连接中断，显示上次同步的数据</p>}
          {page === 0 ? (
            <Home
              key={s.user}
              user={s.user}
              go={go}
              list={list}
              labs={feed?.user === user ? feed.labs : undefined}
            />
          ) : page === -7 ? (
            !s.user ? (
              <button className="btn primary" onClick={() => open("登录")}>
                登录使用 Wagner
              </button>
            ) : matchLock ? (
              <div className="panel">参赛期间暂停使用 Wagner 助教。</div>
            ) : (
              <Suspense fallback="正在连接 Wagner…">
                <Wagner key={s.user} />
              </Suspense>
            )
          ) : page === -6 ? (
            s.user ? (
              <Growth
                key={s.user}
                user={s.user}
                events={
                  list.filter((x) => x.registrationStatus === "已通过").length
                }
              />
            ) : (
              <div className="panel">
                <button className="btn primary" onClick={() => open("登录")}>
                  登录查看个人中心
                </button>
              </div>
            )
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
              <Practice
                inMatch={list.some(
                  (e) =>
                    e.registrationStatus === "已通过" &&
                    ["比赛中", "封榜中"].includes(e.phase),
                )}
                key={s.user}
                user={s.user}
                open={open}
              />
            </ToolsLocked.Provider>
          ) : page === -1 && manage ? (
            <Desk
              s={s}
              list={list}
              go={go}
              open={open}
              actions={
                <>
                  <ThemeToggle />
                  {account}
                </>
              }
              refresh={refresh}
            />
          ) : page > 0 ? (
            g?.id === page ? (
              <Arena
                key={page + ":" + s.user + ":" + g.judge}
                user={s.user}
                bank={!!s.rights[3]}
                refresh={refresh}
                connected={connected}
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
      </PracticeScope.Provider>
      {s.user && !desk && !matchLock && page <= 0 && page !== -7 && (
        <Companion
          key={s.user + ":" + page + ":" + lesson?.item + ":" + lesson?.version}
          hidden={!!modal || !!profile}
          lesson={page === -4 ? lesson : undefined}
        />
      )}
      {!desk && (
        <>
          <footer className="frame between">
            <small>Cyberrange　/　校园网络安全竞赛与实训平台</small>
            <a className="link" href="#/events">
              比赛大厅
            </a>
          </footer>
          <div className="bottom">
            {[House, BookOpen, Trophy, Box, CircleUserRound].map((Icon, i) => (
              <button
                key={i}
                aria-current={
                  (i === 0 && page === 0) ||
                  (i === 1 && page === -4) ||
                  (i === 2 && (page > 0 || page === -2))
                    ? "page"
                    : undefined
                }
                aria-expanded={
                  i === 4
                    ? !!profile && !!profile.closest(".bottom")
                    : undefined
                }
                onClick={(e) =>
                  i === 4
                    ? menu(
                        profile === e.currentTarget ? false : e.currentTarget,
                      )
                    : i === 3
                      ? s.user
                        ? window.dispatchEvent(new Event("labs-show"))
                        : open("登录")
                      : visit([0, -4, -2][i])
                }
              >
                <Icon />
                {["首页", "题库", "比赛", "环境", "我的"][i]}
              </button>
            ))}
          </div>
        </>
      )}
      {profile && (
        <div
          className={
            "accountMenu" + (profile.closest(".bottom") ? " fromBottom" : "")
          }
          id="accountMenu"
          role="group"
          aria-label="个人菜单"
          ref={popup}
          style={{
            right: Math.max(
              12,
              document.documentElement.clientWidth -
                profile.getBoundingClientRect().right,
            ),
            ...(profile.closest(".bottom")
              ? {
                  bottom:
                    innerHeight - profile.getBoundingClientRect().top + 10,
                }
              : { top: profile.getBoundingClientRect().bottom + 12 }),
          }}
        >
          <div className="identity">
            <span>{Array.from(s.user || "访")[0].toUpperCase()}</span>
            <div>
              <b>{s.user || "访客"}</b>
              <small>
                {s.user
                  ? "已参加 " +
                    list.filter((x) => x.registrationStatus === "已通过")
                      .length +
                    " 场比赛"
                  : "登录后开始练习"}
              </small>
            </div>
          </div>
          {s.user && !matchLock && (
            <button onClick={() => visit(-7)}>
              <Sparkles />
              Wagner 助教
            </button>
          )}
          {s.user && (
            <button onClick={() => visit(-6)}>
              <CircleUserRound />
              个人中心
            </button>
          )}
          <button onClick={() => visit(-3)}>
            <Trophy />
            我的比赛
          </button>
          {!locked && (
            <button onClick={() => visit(-5)}>
              <Wrench />
              工具箱
            </button>
          )}
          {manage && (
            <button onClick={() => visit(desk ? 0 : -1)}>
              <PanelsTopLeft />
              {desk ? "返回前台" : "管理工作台"}
            </button>
          )}
          <button
            className={s.user ? "signOut" : ""}
            onClick={() => {
              menu(false);
              open(s.user ? "退出登录" : "登录", s.user || "");
            }}
          >
            {s.user ? (
              <>
                <LogOut />
                退出登录
              </>
            ) : (
              <>
                <LogIn />
                登录 / 注册
              </>
            )}
          </button>
        </div>
      )}
      {modal && (
        <div className={modal === "题目" ? "shade taskSheet" : "shade"}>
          <form
            key={modal}
            onSubmit={submit}
            role="dialog"
            aria-modal="true"
            aria-label={modal}
          >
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
                {g?.labs[task[5]] && !readonly && !g.pausedAt && (
                  <Lab
                    key={g.id + "-" + task[5]}
                    event={g.id}
                    task={task[5]}
                    kind={g.labs[task[5]]}
                  />
                )}
                {g?.pausedAt && <p role="status">比赛已暂停，恢复后可提交。</p>}
                {!readonly && (
                  <input
                    name="value"
                    disabled={!!g?.pausedAt}
                    required
                    placeholder="输入答案"
                  />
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
              <button
                disabled={busy || (modal === "题目" && !!g?.pausedAt)}
                className="green"
              >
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
