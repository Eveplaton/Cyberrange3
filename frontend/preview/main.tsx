import { createRoot } from "react-dom/client";
import { useState } from "react";
import {
  Box,
  Moon,
  Sun,
  House,
  BookOpen,
  Trophy,
  CircleUserRound,
  PanelsTopLeft,
  ArrowLeft,
  ChevronDown,
  Check,
} from "lucide-react";
import { usePreview, type View } from "./state";
import { tasks, time } from "./data";
import { Modal } from "../components/ui";
import { Brand } from "../components/navigation/Brand";
import { Home } from "./Home";
import { Practice, Lobby, Arena } from "./Play";
import { Admin } from "./Admin";
import "../design/layout.css";
import "./pages.css";
function Tools() {
  const [value, set] = useState("Cyberrange");
  return (
    <div className="stack">
      <h1>工具箱</h1>
      <h2>Base64 编码</h2>
      <textarea
        aria-label="待编码文本"
        rows={6}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      <code>
        {btoa(
          Array.from(new TextEncoder().encode(value), (b) =>
            String.fromCharCode(b),
          ).join(""),
        )}
      </code>
    </div>
  );
}
function Environments({ v }: { v: View }) {
  const [close, confirm] = useState("");
  return (
    <Modal drawer title="我的环境" close={() => v.show("")}>
      <small>本地模拟环境 · 仅用于界面演示</small>
      {!v.active.length && (
        <a className="btn" href="#/practice" onClick={() => v.show("")}>
          暂无活动环境，前往题库
        </a>
      )}
      {v.active.map((l) => {
        const key = l.event + "-" + l.task;
        return (
          <section className="surface pad stack" key={key}>
            <div className="between">
              <small>{l.event ? "团队共享 · Mint Lab" : "个人练习"}</small>
              <b>{time(l.end - v.tick)}</b>
            </div>
            <h3>{tasks.find((q) => q.id === l.task)?.name}</h3>
            <div className="row wrap">
              <button
                className="btn primary"
                onClick={() => v.go("room/" + l.event + "/" + l.task)}
              >
                进入环境
              </button>
              <button
                className="btn"
                onClick={() =>
                  v.go(
                    l.event
                      ? "events/" + l.event + "/task/" + l.task
                      : "practice/" + l.task,
                  )
                }
              >
                返回原题
              </button>
              <button
                className="btn"
                disabled={l.renew >= 2}
                onClick={() =>
                  v.setLabs(
                    v.labs.map((x) =>
                      x === l
                        ? { ...x, end: x.end + 900, renew: x.renew + 1 }
                        : x,
                    ),
                  )
                }
              >
                续期 15 分钟
              </button>
              <button className="link danger" onClick={() => confirm(key)}>
                关闭环境
              </button>
            </div>
            {close === key && (
              <div className="row wrap">
                {l.event ? "将影响全队，确认关闭？" : "确认关闭？"}
                <button
                  className="btn danger"
                  onClick={() => {
                    confirm("");
                    v.setLabs(v.labs.filter((x) => x !== l));
                  }}
                >
                  确认关闭
                </button>
                <button className="btn" onClick={() => confirm("")}>
                  取消
                </button>
              </div>
            )}
          </section>
        );
      })}
    </Modal>
  );
}
function Room({ v }: { v: View }) {
  const task = Number(location.hash.split("/")[3]),
    lab = v.active.find((l) => l.event === Number(v.id) && l.task === task);
  const t = tasks.find((q) => q.id === task);
  return (
    <div className="stack">
      <button
        className="link"
        onClick={() =>
          v.go(
            Number(v.id)
              ? "events/" + v.id + "/task/" + task
              : "practice/" + task,
          )
        }
      >
        <ArrowLeft />
        返回原题
      </button>
      {lab && t ? (
        <section className="surface pad stack">
          <div className="between">
            <h2>{t.name}</h2>
            <b>{time(lab.end - v.tick)}</b>
          </div>
          <p>本地演示环境 · 模拟 HTTP 响应</p>
          <pre>
            HTTP/1.1 200 OK
            <br />
            X-Archive: {t.answer}
          </pre>
          <button className="btn" onClick={() => v.show("labs")}>
            管理环境
          </button>
        </section>
      ) : (
        <p>环境已关闭或过期。</p>
      )}
    </div>
  );
}
function App() {
  const v = usePreview();
  const { page, show, guest, admin } = v;
  const theme = (
    <button
      className="icon"
      title={v.dark ? "切换浅色模式" : "切换深色模式"}
      onClick={() => v.theme(!v.dark)}
    >
      {v.dark ? <Sun /> : <Moon />}
    </button>
  );
  const profile = (
    <button
      className="profile"
      aria-label="切换预览角色"
      onClick={() => show("profile")}
    >
      {guest ? (
        "登录预览"
      ) : (
        <>
          <span>A</span>
          <ChevronDown />
        </>
      )}
    </button>
  );
  const actions = (
    <>
      {theme}
      {profile}
    </>
  );
  const links = [
    ["", "首页"],
    ["practice", "题库"],
    ["events", "比赛大厅"],
    ["mine", "我的比赛"],
    ["tools", "工具箱"],
  ];
  const openLabs = () => show(guest ? "profile" : "labs");
  return (
    <>
      {page === "users" && admin ? (
        <Admin v={v} actions={actions} />
      ) : (
        <>
          <header>
            <nav className="frame">
              <Brand />
              <div className="links">
                {links.map(([to, title]) => (
                  <a
                    key={to}
                    href={"#/" + to}
                    onClick={(e) => {
                      if (guest && to === "mine") {
                        e.preventDefault();
                        show("profile");
                      }
                    }}
                    aria-current={page === to ? "page" : undefined}
                  >
                    {title}
                  </a>
                ))}
              </div>
              <div className="row push">
                {!guest && (
                  <button className="btn topLabs" onClick={openLabs}>
                    <Box />
                    我的环境
                    {!!v.active.length && (
                      <span className="count">{v.active.length}</span>
                    )}
                  </button>
                )}
                {theme}
                {admin && (
                  <a href="#/users" className="row adminLink">
                    <PanelsTopLeft />
                    管理
                  </a>
                )}
                {profile}
              </div>
            </nav>
          </header>
          <main className="frame">
            {page === "practice" ? (
              <Practice v={v} />
            ) : page === "events" && v.id ? (
              <Arena key={v.id} v={v} />
            ) : page === "events" || (page === "mine" && !guest) ? (
              <Lobby key={page} v={v} />
            ) : page === "tools" ? (
              <Tools />
            ) : page === "room" && !guest ? (
              <Room v={v} />
            ) : (
              <Home v={v} />
            )}
          </main>
          <footer className="frame between">
            <small>Cyberrange　/　V4.0 本地预览 · 模拟数据</small>
            <button className="link" onClick={() => show("profile")}>
              切换角色
            </button>
          </footer>
          <div className="bottom">
            {[House, BookOpen, Trophy, Box, CircleUserRound].map((Icon, i) => (
              <button
                key={i}
                aria-current={links[i][0] === page ? "page" : undefined}
                onClick={() =>
                  i === 4
                    ? show("profile")
                    : i === 3
                      ? openLabs()
                      : v.go(links[i][0])
                }
              >
                <Icon />
                {["首页", "题库", "比赛", "环境", "我的"][i]}
              </button>
            ))}
          </div>
        </>
      )}
      {v.panel === "profile" && (
        <Modal title="预览身份" close={() => show("")}>
          <p>四组界面使用本地示例数据，刷新页面后重置。</p>
          {["访客", "选手", "管理员"].map((r) => (
            <button
              className="btn"
              key={r}
              aria-pressed={v.role === r}
              onClick={() => {
                v.switchRole(r);
                v.filter({ ...v.filters, favorite: false });
              }}
            >
              {r === "访客"
                ? "访客首页"
                : r === "选手"
                  ? "Alice · 选手首页"
                  : "Alice · 管理工作台"}
              {v.role === r && <Check />}
            </button>
          ))}
          <div className="row wrap">
            {!guest && (
              <button className="btn" onClick={() => v.go("mine")}>
                我的比赛
              </button>
            )}
            <button className="btn" onClick={() => v.go("tools")}>
              工具箱
            </button>
            {theme}
            {!guest && (
              <button className="link" onClick={() => v.switchRole("访客")}>
                退出登录
              </button>
            )}
          </div>
        </Modal>
      )}
      {v.panel === "labs" && !guest && <Environments v={v} />}
      {v.message && (
        <div className="toast" role="status">
          {v.message}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
