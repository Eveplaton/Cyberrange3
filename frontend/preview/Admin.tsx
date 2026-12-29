import { useState, type ReactNode } from "react";
import {
  Menu,
  PanelLeft,
  LayoutDashboard,
  Trophy,
  Users,
  BookOpen,
  Layers,
  Box,
  Shield,
  ChevronDown,
  ChevronRight,
  Plus,
  Ellipsis,
  ArrowUpRight,
  RotateCw,
  Trash2,
  Network,
  ScrollText,
  Upload,
  Send,
} from "lucide-react";
import { Find, Pick, Pager, Modal } from "../components/ui";
import { Brand } from "../components/navigation/Brand";
import { phases } from "./data";
import type { View } from "./state";
const groups: [string, [string, typeof Menu][]][] = [
  ["", [["工作概览", LayoutDashboard]]],
  [
    "赛事管理",
    [
      ["赛事列表", Trophy],
      ["报名审核", Users],
    ],
  ],
  [
    "题库管理",
    [
      ["公共题库", BookOpen],
      ["批量导入", Upload],
      ["练习发布", Send],
    ],
  ],
  [
    "Docker 资源",
    [
      ["镜像管理", Layers],
      ["容器管理", Box],
      ["网络拓扑", Network],
    ],
  ],
  [
    "系统管理",
    [
      ["账号与权限", Users],
      ["安全中心", Shield],
      ["审计日志", ScrollText],
      ["回收站", Trash2],
    ],
  ],
];
export function Admin({ v, actions }: { v: View; actions: ReactNode }) {
  const { small, fold, closed, collapse } = v;
  const [query, search] = useState(""),
    [status, select] = useState(""),
    [page, go] = useState(0),
    [trash, bin] = useState(false);
  const reset = () => {
    search("");
    select("");
    go(0);
  };
  const menu = (
    <>
      {groups.map(([group, items]) => (
        <div className="navgroup" key={group}>
          {group && (
            <button
              className="between"
              aria-expanded={!closed.includes(group)}
              onClick={() =>
                collapse(
                  closed.includes(group)
                    ? closed.filter((x) => x !== group)
                    : [group, ...closed],
                )
              }
            >
              {group}
              {closed.includes(group) ? <ChevronRight /> : <ChevronDown />}
            </button>
          )}
          {(small || !closed.includes(group)) &&
            items.map(([name, Icon]) => {
              const enabled = ["赛事列表", "回收站"].includes(name);
              return (
                <button
                  key={name}
                  className="row"
                  aria-current={
                    (trash ? "回收站" : "赛事列表") === name
                      ? "page"
                      : undefined
                  }
                  disabled={!enabled}
                  title={enabled ? name : name + " · 第二阶段"}
                  onClick={() => {
                    reset();
                    bin(name === "回收站");
                    v.show("");
                  }}
                >
                  <Icon />
                  <span>{name}</span>
                </button>
              );
            })}
        </div>
      ))}
    </>
  );
  const data = v.list.filter(
    (c) =>
      v.hidden.includes(c.id) === trash &&
      (!status || status === c.phase) &&
      c.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const p = Math.min(page, Math.max(0, Math.ceil(data.length / 10) - 1));
  const item = v.list.find((c) => c.id === v.target)!;
  const close = () => v.show("");
  return (
    <div className={"admin " + (small ? "fold" : "")}>
      <aside>
        <Brand />
        {menu}
      </aside>
      <div className="work">
        <header>
          <div className="row">
            <button
              className="icon"
              aria-label="切换侧栏"
              onClick={() =>
                matchMedia("(max-width: 900px)").matches
                  ? v.show("side")
                  : fold(!small)
              }
            >
              <PanelLeft />
            </button>
            <small className="crumb">
              {trash ? "系统管理" : "赛事管理"}　/
            </small>
            <b>{trash ? "回收站" : "赛事列表"}</b>
            <a className="link push" href="#/">
              返回前台
              <ArrowUpRight />
            </a>
            {actions}
          </div>
        </header>
        <main>
          <div className="title between">
            <h1>{trash ? "回收站" : "赛事列表"}</h1>
            {!trash && (
              <button className="btn primary" onClick={() => v.show("new")}>
                <Plus />
                创建赛事
              </button>
            )}
          </div>
          <div className="controls">
            <Find
              hint="搜索赛事"
              value={query}
              change={(q) => {
                go(0);
                search(q);
              }}
            />
            <Pick
              name="状态"
              value={status}
              change={(s) => {
                go(0);
                select(s);
              }}
              items={phases}
            />
            <button
              className="btn"
              onClick={() => {
                reset();
                v.notify("已刷新本地赛事列表");
              }}
            >
              <RotateCw />
              刷新
            </button>
          </div>
          <div className="surface table">
            <div className="arow head">
              {["赛事名称", "状态", "赛制", "报名", "开赛日期", "操作"].map(
                (x) => (
                  <span key={x}>{x}</span>
                ),
              )}
            </div>
            {data.slice(p * 10, p * 10 + 10).map((c) => (
              <div className="arow" key={c.id}>
                <b>{c.name}</b>
                <span
                  className={
                    "badge " +
                    (c.phase === "比赛中"
                      ? ""
                      : c.phase === "报名中"
                        ? "blue"
                        : "neutral")
                  }
                >
                  {c.phase}
                </span>
                <span>{c.mode}</span>
                <span>
                  {c.count} {c.mode === "团队赛" ? "队" : "人"}
                </span>
                <span>{c.date}</span>
                <div className="row">
                  {trash ? (
                    <button
                      className="link"
                      onClick={() => v.hide(v.hidden.filter((i) => i !== c.id))}
                    >
                      恢复
                    </button>
                  ) : (
                    <>
                      <button
                        className="link"
                        onClick={() => {
                          v.pick(c.id);
                          v.show("edit");
                        }}
                      >
                        编辑
                      </button>
                      <button
                        className="icon compact"
                        aria-label={"更多操作 " + c.name}
                        onClick={() => {
                          v.pick(c.id);
                          v.show("more");
                        }}
                      >
                        <Ellipsis />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
            {!data.length && <p className="pad">暂无符合条件的赛事</p>}
          </div>
          <Pager total={data.length} size={10} page={p} go={go} />
          <small>
            本地设计预览 · 赛事列表与赛事回收站可操作，其他模块将在定稿后接入。
          </small>
        </main>
      </div>
      {v.panel === "side" && (
        <Modal drawer title="管理导航" close={close}>
          {menu}
        </Modal>
      )}
      {v.panel === "more" && (
        <Modal title={item.name} close={close}>
          <button className="btn" onClick={() => v.show("edit")}>
            编辑赛事
          </button>
          {item.phase !== "草稿" && (
            <a href={"#/events/" + item.id} className="btn">
              查看赛事
            </a>
          )}
          <button className="btn danger" onClick={() => v.show("delete")}>
            <Trash2 />
            移入回收站
          </button>
        </Modal>
      )}
      {v.panel === "delete" && (
        <Modal title="移入回收站？" close={close}>
          <p>{item.name} 可在回收站恢复。</p>
          <button
            className="btn danger"
            onClick={() => {
              v.hide([...v.hidden, item.id]);
              close();
            }}
          >
            确认移入
          </button>
          <button className="btn" onClick={close}>
            取消
          </button>
        </Modal>
      )}
      {["edit", "new"].includes(v.panel) && (
        <Modal
          title={v.panel === "edit" ? "编辑赛事" : "创建赛事"}
          close={close}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget),
                name = String(d.get("name")).trim();
              if (!name) return;
              v.update({
                ...(v.panel === "edit"
                  ? item
                  : {
                      id: Math.max(...v.list.map((c) => c.id)) + 1,
                      count: 0,
                      joined: false,
                      phase: "草稿",
                    }),
                name,
                mode: String(d.get("mode")),
                date: String(d.get("date")),
              });
              reset();
              close();
              v.notify("已保存至本地预览");
            }}
          >
            <label>
              赛事名称
              <input
                name="name"
                required
                maxLength={50}
                pattern=".*[^ ].*"
                defaultValue={v.panel === "edit" ? item.name : ""}
              />
            </label>
            <label>
              赛制
              <select
                name="mode"
                defaultValue={v.panel === "edit" ? item.mode : "个人赛"}
              >
                <option>个人赛</option>
                <option>团队赛</option>
              </select>
            </label>
            <label>
              开赛日期
              <input
                type="date"
                name="date"
                required
                defaultValue={v.panel === "edit" ? item.date : "2027-01-02"}
              />
            </label>
            <button className="btn primary">
              {v.panel === "edit" ? "保存修改" : "保存草稿"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
