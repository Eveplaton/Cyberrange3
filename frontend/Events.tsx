import { useState } from "react";
import { ArrowUpRight, Check, Shield } from "lucide-react";
import type { Game, Summary, Open } from "./api";
export function Lobby({
  list,
  enter,
  canCreate,
  open,
}: {
  list: Summary[];
  enter: (id: number) => void;
  canCreate: boolean;
  open: Open;
}) {
  const [query, set] = useState("");
  const filtered = list.filter((x) => (x.title + x.phase).includes(query));
  return (
    <>
      <section>
        <small>CYBERRANGE　 /　 COMPETITIONS</small>
        <h1>比赛大厅</h1>
        <p>
          共 {list.length} 场比赛　 ·　 已参加{" "}
          {list.filter((x) => x.team).length} 场
        </p>
        {canCreate && (
          <button className="green" onClick={() => open("创建赛事")}>
            ＋ 创建赛事
          </button>
        )}
      </section>
      <div className="toolbar">
        <h2>全部赛事</h2>
        <input
          className="right"
          placeholder="搜索赛事名称或状态"
          value={query}
          onChange={(e) => set(e.target.value)}
        />
      </div>
      <div className="grid">
        {filtered.map((x) => (
          <button key={x.id} className="card" onClick={() => enter(x.id)}>
            <span>
              赛事 #{x.id}
              <b>{x.phase}</b>
            </span>
            <h3>{x.title}</h3>
            <p>{x.description || "团队赛 · 校园实训"}</p>
            <span>
              {x.count} 支队伍　{x.team ? "我的队伍 · " + x.team : "进入赛事"}
              <ArrowUpRight />
            </span>
          </button>
        ))}
      </div>
      {!filtered.length && "未找到匹配的比赛"}
    </>
  );
}
export function Arena({
  g,
  open,
  back,
}: {
  g: Game;
  open: Open;
  back: () => void;
}) {
  const [tab, set] = useState("赛题");
  return (
    <>
      <button onClick={back}>← 比赛大厅</button>
      <section>
        <small>CYBERRANGE　 /　 #{g.id}</small>
        <h1>{g.title}</h1>
        {g.description && <p>{g.description}</p>}
        <p>
          {g.phase}　·　{g.ranks.length} 支队伍　·　{g.me || "未报名"}
        </p>
        {!g.me && ["报名中", "比赛中"].includes(g.phase) && (
          <button className="green" onClick={() => open("创建队伍")}>
            报名参赛
          </button>
        )}
      </section>
      <div className="toolbar">
        {["赛题", "积分榜", "提交记录", ...(g.judge ? ["赛事管理"] : [])].map(
          (x) => (
            <button
              key={x}
              className={tab === x ? "active" : ""}
              onClick={() => set(x)}
            >
              {x === "赛事管理" && <Shield size={16} />}
              {x}
            </button>
          ),
        )}
      </div>
      {(tab === "赛题" || tab === "赛事管理") && g.judge && (
        <div className="toolbar">
          <h2>题目管理 · {g.tasks.length}</h2>
          {g.phase === "报名中" ? (
            <button className="green" onClick={() => open("新建题目")}>
              ＋ 新建题目
            </button>
          ) : (
            <small>开赛后题目已锁定</small>
          )}
        </div>
      )}
      {tab === "赛题" && !g.tasks.length && <p>本场暂无题目</p>}
      {tab === "赛题" && (
        <div className="grid">
          {g.tasks.map(([cat, title, points, , , i]) => (
            <button
              key={i}
              className="card"
              disabled={
                !g.judge && !g.me && !["报名中", "比赛中"].includes(g.phase)
              }
              onClick={() =>
                g.me || g.judge ? open("题目", String(i)) : open("创建队伍")
              }
            >
              <span>
                {cat}
                <b>{points} pts</b>
              </span>
              <h3>{title}</h3>
              <span>
                {g.done.includes(i) ? (
                  <>
                    已完成 <Check />
                  </>
                ) : g.phase === "报名中" ? (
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
          {g.phase === "封榜中" && <p>公开排名已冻结</p>}
          {g.ranks.map(([name, n], i) => (
            <article key={name}>
              #{i + 1}　{name}
              {g.me === name ? " · 本队" : ""}
              <b>{n} pts</b>
            </article>
          ))}
          {!g.ranks.length && "暂无报名队伍"}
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
          <div className="toolbar">
            <button onClick={() => open("编辑赛事")}>编辑赛事</button>
            {g.options.length > 0 && (
              <button className="green" onClick={() => open("切换阶段")}>
                切换阶段
              </button>
            )}
          </div>
          {g.tasks.map(([category, title, points, , , id]) => (
            <article key={id}>
              <button onClick={() => open("题目", String(id))}>{title}</button>
              <small>{category}</small>
              <b>{points} pts</b>
              {g.phase === "报名中" && (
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
          <h2>报名名单 · {g.roster.length} 人</h2>
          {g.roster.map(([team, user]) => (
            <article key={user}>
              {user}
              <b>{team}</b>
              {g.phase === "报名中" && (
                <button onClick={() => open("移出名单", user)}>移除</button>
              )}
            </article>
          ))}
        </>
      )}
    </>
  );
}
