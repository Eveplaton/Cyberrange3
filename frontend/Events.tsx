import { Library } from "./Library";
import { Registration } from "./Registrations";
import { Reports } from "./Reports";
import { Listing, Board } from "./Portal";
import { Controls, Timer, date, exportRanks } from "./Flow";
import { useState } from "react";
import { Check, Shield } from "lucide-react";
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
  const filtered = list.filter(
    (x) =>
      (filter === "全部赛事" ||
        filter === x.phase ||
        (filter === "我参加的" && x.team) ||
        (filter === "我管理的" && x.judge)) &&
      (x.title + x.phase).includes(query),
  );
  return (
    <>
      <section>
        <small>CYBERRANGE　 /　 COMPETITIONS</small>
        <h1>{mine ? "我的比赛" : "比赛大厅"}</h1>
        <p>
          共 {list.length} 场比赛　 ·　 已参加{" "}
          {list.filter((x) => x.team).length} 场
        </p>
        {canCreate && !mine && (
          <button className="green" onClick={() => open("创建赛事")}>
            ＋ 创建赛事
          </button>
        )}
      </section>
      <div className="toolbar">
        {[
          "全部赛事",
          "我参加的",
          "我管理的",
          "报名中",
          "比赛中",
          "封榜中",
          "已结束",
          "复现中",
        ].map((f) => (
          <button
            key={f}
            className={filter === f ? "active" : ""}
            onClick={() => select(f)}
          >
            {f}
          </button>
        ))}
        <input
          className="right"
          placeholder="搜索赛事名称或状态"
          value={query}
          onChange={(e) => set(e.target.value)}
        />
      </div>
      <Listing items={filtered} go={enter} />
    </>
  );
}
export function Arena({
  user,
  bank,
  refresh,
  g,
  open,
  back,
}: {
  g: Game;
  user: string | null;
  bank: boolean;
  refresh: () => Promise<void>;
  open: Open;
  back: () => void;
}) {
  const [tab, set] = useState(
    g.judge ? "赛事管理" : g.phase === "已结束" ? "积分榜" : "赛题",
  );
  const [category, choose] = useState("全部");
  const [copied, copy] = useState(false);
  const pre = ["草稿", "报名中"].includes(g.phase);
  const rank = g.ranks.findIndex((x) => x[0] === g.me);
  return (
    <>
      <button onClick={back}>← 比赛大厅</button>
      <section>
        <small>CYBERRANGE　 /　 #{g.id}</small>
        <h1>{g.title}</h1>
        {g.description && <p>{g.description}</p>}
        <p>
          {g.phase}　·　{g.ranks.length}{" "}
          {g.rule.mode === "solo" ? "人" : "支队伍"}　·　
          {g.judge ? "赛事管理" : g.me || "未报名"}
        </p>
        <Timer g={g} />
        <p>
          {g.start
            ? "开赛 " +
              date(g.start) +
              (g.freeze ? "　封榜 " + date(g.freeze) : "") +
              "　结束 " +
              date(g.finish)
            : "裁判手动控制赛程"}
          　·　同分按最后一次得分先后排序
        </p>
        {g.approved && (
          <p>
            公开排名 #{rank + 1}　·　{g.ranks[rank]?.[1]} 分　·　
            {g.rule.mode === "solo" ? "选手" : "成员"} {g.teammates.join("、")}
          </p>
        )}
      </section>
      {!g.judge && (
        <Registration user={user} g={g} refresh={refresh} open={open} />
      )}
      {g.approved && (
        <div className="numbers compact">
          {[
            ["我的积分", g.ranks[rank]?.[1] || 0],
            ["公开排名", "#" + (rank + 1)],
            ["完成题目", pre ? "—" : g.done.length + " / " + g.tasks.length],
            g.rule.mode === "solo"
              ? ["参赛人数", g.ranks.length]
              : ["队伍成员", g.teammates.length],
          ].map(([t, n]) => (
            <div key={t}>
              <div>
                <small>{t}</small>
                <strong key={n}>{n}</strong>
              </div>
            </div>
          ))}
        </div>
      )}
      {g.rule.mode === "team" && g.invite && (
        <article>
          队伍邀请码 <code>{g.invite}</code>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(g.invite!);
                copy(true);
                setTimeout(() => copy(false), 2000);
              } catch {
                window.prompt("复制邀请码", g.invite!);
              }
            }}
          >
            {copied ? "已复制" : "复制邀请码"}
          </button>
        </article>
      )}
      {g.notices.length > 0 && (
        <article>
          <b>最新公告</b>
          {g.notices[0][0]}
        </article>
      )}
      {g.phase === "封榜中" && (
        <article>公开排名已冻结，仍可提交答案。结束后公布最终分数。</article>
      )}
      {g.phase === "复现中" && <article>赛后练习不改变正式成绩。</article>}
      <div className="toolbar">
        {[
          "赛题",
          "积分榜",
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
            className={tab === x ? "active" : ""}
            onClick={() => set(x)}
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
      {tab === "赛事管理" && g.judge && <Controls g={g} open={open} />}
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
      {tab === "赛题" && (
        <div className="grid">
          {g.tasks
            .filter((t) => category === "全部" || t[0] === category)
            .map(([cat, title, points, , , i]) => (
              <button
                key={i}
                className={g.done.includes(i) ? "card solved" : "card"}
                disabled={
                  !g.judge && !g.me && !["报名中", "比赛中"].includes(g.phase)
                }
                onClick={() =>
                  g.me || g.judge ? open("题目", String(i)) : open("创建队伍")
                }
              >
                <span>
                  {cat}
                  {g.labs[i] ? " · Docker" : ""}
                  <b>{points} pts</b>
                </span>
                <h3>{title}</h3>
                <span>
                  {g.done.includes(i) ? (
                    <>
                      已完成 <Check />
                    </>
                  ) : pre ? (
                    "待开赛"
                  ) : (
                    "查看题目"
                  )}
                </span>
              </button>
            ))}
        </div>
      )}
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
            <article key={name}>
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
