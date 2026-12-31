import { MatchScreen } from "./MatchScreen";
import { Preflight, MatchControl } from "./MatchDesk";
import { Library } from "./Library";
import { Registration } from "./Registrations";
import { Reports } from "./Reports";
import { Board } from "./Portal";
import { Listing } from "./Home";
import { Controls, Timer, date, exportRanks } from "./Flow";
import { useState } from "react";
import { Trophy, Flag, Box, ArrowUpRight, Check, Shield } from "lucide-react";
import type { Game, Summary, Open } from "./api";
export function Lobby({
  mine,
  list,
  enter,
  canCreate,
  open,
}: {
  mine: boolean;
  list: Summary[];
  enter: (id: number) => void;
  canCreate: boolean;
  open: Open;
}) {
  const [query, set] = useState("");
  const [filter, select] = useState("全部赛事");
  const items = (f: string) =>
    list.filter(
      (x) =>
        (f === "全部赛事" ||
          x.phase === f ||
          (f === "我参加的" && x.team) ||
          (f === "我管理的" && x.judge)) &&
        (x.title + x.phase).toLowerCase().includes(query.trim().toLowerCase()),
    );
  return (
    <div className="lobby">
      <div className="between wrap">
        <h1>{mine ? "我的比赛" : "比赛大厅"}</h1>
        <div className="row">
          <input
            type="search"
            aria-label="搜索赛事"
            placeholder="搜索赛事名称或状态"
            value={query}
            onChange={(e) => set(e.target.value)}
          />
          {canCreate && !mine && (
            <button className="btn primary" onClick={() => open("创建赛事")}>
              ＋ 创建赛事
            </button>
          )}
        </div>
      </div>
      <div className="tabs">
        {[
          "全部赛事",
          "比赛中",
          "报名中",
          "已结束",
          "封榜中",
          "复现中",
          ...(!mine ? ["我参加的"] : []),
          ...(list.some((x) => x.judge) ? ["我管理的", "草稿"] : []),
        ].map((f) => (
          <button key={f} aria-pressed={f === filter} onClick={() => select(f)}>
            {f}
            <span className="tabNum">{items(f).length}</span>
          </button>
        ))}
      </div>
      <Listing items={items(filter)} go={enter} />
    </div>
  );
}
export function Arena({
  user,
  bank,
  connected,
  refresh,
  g,
  open,
  back,
}: {
  g: Game;
  user: string | null;
  bank: boolean;
  connected: boolean;
  refresh: () => Promise<void>;
  open: Open;
  back: () => void;
}) {
  const [tab, set] = useState(() => {
    const key = sessionStorage.getItem("cr.tab") || "";
    sessionStorage.removeItem("cr.tab");
    const [eid, t] = key.split(":");
    return g.judge
      ? eid === String(g.id) &&
        ["赛事管理", "报名审核", "赛题", "积分榜"].includes(t)
        ? t
        : "赛事管理"
      : g.phase === "已结束"
        ? "积分榜"
        : "赛题";
  });
  const [category, choose] = useState("全部");

  const pre = ["草稿", "报名中"].includes(g.phase);
  const rank = g.ranks.findIndex((x) => x[0] === g.me);
  return (
    <>
      <button className="link" onClick={back}>
        ← 比赛大厅
      </button>
      <div className="title">
        <div className="between wrap">
          <h1>{g.title}</h1>
          <div className="badge row">
            {g.pausedAt ? "已暂停" : g.hold ? "暂缓开赛" : g.phase}
            {!g.hold && <Timer g={g} />}
          </div>
        </div>
        {g.description && <p className="description">{g.description}</p>}
        <details className="schedule">
          <summary>
            {user && (
              <span className={"sync41" + (connected ? " active41" : "")}>
                {connected ? "实时同步" : "定时刷新"}
              </span>
            )}
            {g.rule.mode === "solo" ? "个人赛" : "团队赛"} ·{" "}
            {g.start ? date(g.start) + " – " + date(g.finish) : "手动赛程"} ·{" "}
            {g.judge ? "赛事管理" : g.me || "未报名"}　详情
          </summary>
          <p>
            {g.ranks.length} 个参赛单位　
            {g.freeze ? "封榜 " + date(g.freeze) : ""}
            　同分按最后一次得分先后排序
          </p>
          {g.approved && <p>成员　{g.teammates.join("、")}</p>}
        </details>
      </div>
      {!g.judge && (!g.approved || pre) && (
        <Registration user={user} g={g} refresh={refresh} open={open} />
      )}
      {g.approved && (
        <div className="stats surface">
          {[Trophy, Flag, Check, Box].map((Icon, i) => (
            <div key={i}>
              <Icon />
              <div>
                <small>
                  {
                    [
                      g.rule.mode === "team" ? "本队积分" : "我的积分",
                      "公开排名",
                      "已解题",
                      g.rule.mode === "solo" ? "参赛人数" : "队伍成员",
                    ][i]
                  }
                </small>
                <strong>
                  {
                    [
                      g.myScore ?? g.ranks[rank]?.[1] ?? 0,
                      rank >= 0 ? "#" + (rank + 1) : "—",
                      pre ? "—" : g.done.length + " / " + g.tasks.length,
                      g.rule.mode === "solo"
                        ? g.ranks.length
                        : g.teammates.length,
                    ][i]
                  }
                </strong>
              </div>
            </div>
          ))}
        </div>
      )}
      {g.hold && (
        <article className="alert41">
          暂缓开赛 ·{" "}
          {g.judge
            ? g.stopReason + "。修复后请重新编辑赛程，或清空时间改为手动开赛。"
            : "请等候裁判重新安排赛程。"}
        </article>
      )}
      {!!g.pausedAt && (
        <article className="alert41" role="status">
          比赛已暂停 · {g.stopReason}。暂不接受提交，已有环境仍会到期。
        </article>
      )}
      {g.notices.length > 0 && (
        <article>
          <b>最新公告</b>
          {g.notices[0][0]}
        </article>
      )}
      {g.phase === "封榜中" && (
        <article className="alert41">
          公开排名已冻结
          {g.approved ? "，上方积分仅本人或本队可见，仍按有效提交更新" : ""}
          。结算后公布最终排名。
        </article>
      )}
      {g.phase === "复现中" && <article>赛后练习不改变正式成绩。</article>}
      <div className="tabs">
        {[
          "赛题",
          "积分榜",
          ...(g.trendTasks ? ["赛事大屏"] : []),
          "提交记录",
          "公告",
          ...(g.judge ? ["赛事管理", "报名审核"] : []),
          ...(g.judge && bank && pre ? ["赛事选题"] : []),
          ...((g.judge || g.approved) && ["已结束", "复现中"].includes(g.phase)
            ? ["WriteUp"]
            : []),
        ].map((x) => (
          <button
            key={x}
            aria-pressed={tab === x}
            onClick={() => {
              set(x);
              if (x === "WriteUp") void refresh();
            }}
          >
            {x === "赛事管理" && <Shield size={16} />}
            {x}
          </button>
        ))}
      </div>
      {tab === "报名审核" && g.judge && (
        <Registration user={user} g={g} refresh={refresh} open={open} />
      )}
      {tab === "赛事选题" &&
        g.judge &&
        bank &&
        (pre ? (
          <Library arena={{ g, refresh }} />
        ) : (
          <article>赛事已开赛，选题已锁定。</article>
        ))}
      {tab === "WriteUp" && (g.judge || g.approved) && (
        <Reports g={g} refresh={refresh} />
      )}
      {tab === "赛事管理" && g.judge && (
        <>
          <Controls g={g} open={open} />
          {pre && (
            <Preflight
              key={[
                g.id,
                g.phase,
                g.start,
                g.tasks.length,
                g.roster.length,
              ].join("-")}
              g={g}
              open={open}
            />
          )}
          {["比赛中", "封榜中"].includes(g.phase) && (
            <MatchControl g={g} refresh={refresh} />
          )}
        </>
      )}
      {tab === "公告" && (
        <>
          {!g.notices.length && "暂无公告"}
          {g.notices.map(([body, when], i) => (
            <article key={i}>
              {body}
              <small>
                {new Date(when.replace(" ", "T") + "Z").toLocaleString()}
              </small>
            </article>
          ))}
        </>
      )}
      {tab === "赛事管理" && g.judge && (
        <div className="toolbar">
          <h2>题目管理 · {g.tasks.length}</h2>
          {pre ? (
            <button className="green" onClick={() => open("新建题目")}>
              ＋ 新建题目
            </button>
          ) : (
            <small>开赛后题目已锁定</small>
          )}
        </div>
      )}
      {tab === "赛题" && !g.tasks.length && (
        <article>
          {g.judge
            ? "在赛事管理中添加题目"
            : !g.me
              ? "仅通过审核的参赛者可查看题目"
              : g.approved
                ? "已通过审核，开赛后将自动显示赛题"
                : "审核通过且开赛后才能查看题目"}
        </article>
      )}
      {tab === "赛题" && g.tasks.length > 0 && (
        <div className="toolbar">
          {Array.from(new Set(["全部", ...g.tasks.map((t) => t[0])])).map(
            (cat) => (
              <button
                className={cat === category ? "active" : ""}
                key={cat}
                onClick={() => choose(cat)}
              >
                {cat}
              </button>
            ),
          )}
          <small>
            已完成 {g.done.length} / {g.tasks.length}
          </small>
        </div>
      )}
      {tab === "赛题" &&
        Array.from(new Set(g.tasks.map((t) => t[0])))
          .filter((x) => category === "全部" || x === category)
          .map((cat) => {
            const items = g.tasks.filter((t) => t[0] === cat);
            return (
              <section key={cat}>
                <h2 className="row group">
                  {cat}
                  <small>
                    {items.filter((q) => g.done.includes(q[5])).length} /{" "}
                    {items.length}
                  </small>
                </h2>
                <div className="tasks">
                  {items.map(([cat, title, points, , , id]) => (
                    <button
                      key={id}
                      className={
                        "surface pad stack task card " +
                        (g.done.includes(id) ? "solved" : "")
                      }
                      disabled={
                        !g.judge &&
                        !g.me &&
                        !["报名中", "比赛中"].includes(g.phase)
                      }
                      onClick={() =>
                        g.me || g.judge
                          ? open("题目", String(id))
                          : open("创建队伍")
                      }
                    >
                      <div className="between">
                        <span className="category" data-category={cat}>
                          {cat}
                        </span>
                        <b>{points} pts</b>
                      </div>
                      <h3>{title}</h3>
                      <small className="row">
                        {g.done.includes(id) ? (
                          <>
                            <Check />
                            已完成
                          </>
                        ) : pre ? (
                          "待开赛"
                        ) : g.labs[id] ? (
                          <>
                            <Box />
                            Docker
                          </>
                        ) : (
                          "查看题目"
                        )}
                        <ArrowUpRight className="push" />
                      </small>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
      {tab === "积分榜" && (
        <>
          <Board g={g} />
          {g.phase === "封榜中" && <p>公开排名已冻结</p>}
          {g.judge && ["已结束", "复现中"].includes(g.phase) && (
            <button className="green" onClick={() => exportRanks(g)}>
              导出最终成绩 CSV
            </button>
          )}
          {g.ranks.map(([name, n], i) => (
            <article key={name} className={g.me === name ? "solved" : ""}>
              #{i + 1}　{name}
              {g.me === name
                ? g.rule.mode === "solo"
                  ? " · 我"
                  : " · 本队"
                : ""}
              <b>{n} pts</b>
            </article>
          ))}
          {!g.ranks.length && "暂无通过审核的参赛者"}
        </>
      )}
      {tab === "赛事大屏" && g.trendTasks && (
        <MatchScreen key={g.id} g={g} connected={connected} />
      )}
      {tab === "提交记录" && (
        <>
          {g.history.map(([i, n, p, time], k) => (
            <article key={k}>
              {g.tasks.find((q) => q[5] === i)?.[1]}　{time} UTC
              <b>{n ? (p ? "练习完成" : "+" + n) : "未通过"}</b>
            </article>
          ))}
          {!g.history.length && "暂无提交记录"}
        </>
      )}
      {tab === "赛事管理" && g.judge && (
        <>
          {g.tasks.map(([category, title, points, , , id]) => (
            <article key={id}>
              <button onClick={() => open("题目", String(id))}>{title}</button>
              <small>{category}</small>
              <b>{points} pts</b>
              {pre && (
                <>
                  <button onClick={() => open("编辑题目", String(id))}>
                    编辑
                  </button>
                  <button onClick={() => open("删除题目", String(id))}>
                    删除
                  </button>
                </>
              )}
            </article>
          ))}
        </>
      )}
    </>
  );
}
