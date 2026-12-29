import { Modal } from "./components/ui";
import { Ellipsis } from "lucide-react";
import { date } from "./Flow";
import { useState, useEffect } from "react";
import { api, type Summary, type Access } from "./api";
import { UploadCloud, ArchiveRestore } from "lucide-react";
import "./admin34.css";
type Batch = {
  rows: {
    title: string;
    prompt: string;
    difficulty: string;
    category: string;
    points: number;
    kind: string;
    files: number;
  }[];
  token: string;
};
export function Importer({ done }: { done: () => void }) {
  const [file, pick] = useState<File>(),
    [data, set] = useState<Batch>(),
    [msg, tell] = useState(""),
    [busy, lock] = useState(false);
  async function submit(commit: boolean) {
    if (!file || busy) return;
    const form = new FormData();
    form.append("file", file);
    lock(true);
    tell("");
    try {
      const res = await fetch(
        "/api/v1/bank/import/" + (commit ? "confirm" : "preview"),
        {
          method: "POST",
          headers: { "X-Batch": data?.token || "" },
          body: form,
        },
      );
      if (res.status === 413) throw Error("文件过大");
      const body = await res.json();
      if (!res.ok) throw Error(body.detail || "导入失败");
      set(body);
      tell(
        commit ? "导入完成，已保存为草稿。" : "校验通过，请在 15 分钟内确认。",
      );
    } catch (e) {
      set(undefined);
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="box34">
      <div className="eyebrow">QUESTION IMPORT</div>
      <h3>批量导入公共题库</h3>
      <p>
        下载模板，填写题目。CSV 与 JSON 使用 UTF-8，附件放入 ZIP 的 attachments
        目录。CSV 中多个附件路径用分号分隔。
      </p>
      <div className="rail34">
        {["csv", "json", "zip"].map((f) => (
          <a key={f} href={"/api/v1/bank/templates/" + f} download>
            {f.toUpperCase()} 模板 ↓
          </a>
        ))}
      </div>
      <label
        className="drop34"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy) {
            pick(e.dataTransfer.files[0]);
            set(undefined);
            tell("");
          }
        }}
      >
        <UploadCloud size={30} />
        {file?.name || "拖放或点击选择导入文件"}
        <small>最多 100 题 · 清单 4 MB · ZIP 30 MB · 解压后 100 MB</small>
        <input
          type="file"
          hidden
          disabled={busy}
          accept=".csv,.json,.zip"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            set(undefined);
            tell("");
          }}
        />
      </label>
      <p role="status">{msg}</p>
      {data?.rows.map((q, i) => (
        <div className="line34" key={i}>
          <small>{i + 1}</small>
          <details>
            <summary>
              {q.title} · {q.difficulty}
            </summary>
            <p>{q.prompt}</p>
          </details>
          <span>
            {q.category} · {q.points} 分 · {q.files} 个附件 · {q.kind || "静态"}
          </span>
        </div>
      ))}
      {data && !data.token ? (
        <button className="green" onClick={done}>
          查看题库
        </button>
      ) : (
        <button
          disabled={!file || busy}
          className="green"
          onClick={() => submit(!!data)}
        >
          {busy
            ? "处理中…"
            : data
              ? "确认导入 " + data.rows.length + " 题"
              : "校验并预览"}
        </button>
      )}
    </div>
  );
}
type Trash = {
  id: number;
  kind: string;
  ref: number;
  title: string;
  state: string;
  actor: string;
  at: number;
  links: number;
};
export function Recycle() {
  const [rows, set] = useState<Trash[]>([]),
    [msg, tell] = useState("");
  function load() {
    api<Trash[]>("admin/trash")
      .then(set)
      .catch((e) => tell(e.message));
  }
  useEffect(load, []);
  return (
    <div className="box34">
      <p>
        恢复后，练习需重新发布，未开始的赛事需重新设置赛程。历史成绩和关联版本保留。
      </p>
      {msg && <p role="status">{msg}</p>}
      {!rows.length && <p>暂无可恢复资源</p>}
      {rows.map((x) => (
        <div className="line34" key={x.id}>
          <b>
            {x.kind === "bank" ? "题目" : "赛事"} #{x.ref}
          </b>
          <strong>{x.title}</strong>
          <span>
            {x.state} · {x.links} {x.kind === "bank" ? "次引用" : "人报名"}
          </span>
          <small>
            {x.actor} · {new Date(x.at * 1000).toLocaleString()}
          </small>
          <button
            onClick={async () => {
              if (confirm("确认恢复「" + x.title + "」？"))
                try {
                  tell(
                    await api<string>("admin/trash/" + x.id + "/restore", {}),
                  );
                  load();
                } catch (e) {
                  tell((e as Error).message);
                }
            }}
          >
            <ArchiveRestore size={16} />
            恢复
          </button>
        </div>
      ))}
    </div>
  );
}
export function EventRow({
  x,
  s,
  go,
  review,
}: {
  x: Summary;
  s: Access;
  go: (i: number) => void;
  review: boolean;
}) {
  const [more, show] = useState(false);
  const [msg, tell] = useState(""),
    [removed, hide] = useState(false);
  async function act(action: string) {
    const path = "events/" + x.id + "/";
    try {
      if (action === "duplicate") {
        const title = prompt(
          "复制配置和赛题到新草稿，不复制人员、时间与成绩",
          x.title + " · 副本",
        );
        if (title) go(await api<number>(path + action, { title }));
      } else {
        const impact = await api<{
          members: number;
          labs: number;
          scores: number;
        }>(path + "impact");
        const name = prompt(
          "将隐藏 " +
            impact.members +
            " 名成员、" +
            impact.scores +
            " 条提交，撤销队伍码并回收 " +
            impact.labs +
            " 个实例。请输入完整名称确认删除：" +
            x.title,
        );
        if (name === null) return;
        await api(path + action, { confirm: name });
        hide(true);
      }
    } catch (e) {
      tell((e as Error).message);
    }
  }
  if (removed) return <p>「{x.title}」已移入回收站</p>;
  function visit(tab: string) {
    sessionStorage.setItem("cr.tab", x.id + ":" + tab);
    go(x.id);
  }
  return (
    <div className="arow">
      <b>{x.title}</b>
      <span
        className={
          "badge " +
          (x.phase === "报名中"
            ? "blue"
            : x.phase === "比赛中"
              ? ""
              : "neutral")
        }
      >
        {x.phase}
      </span>
      <span>{x.mode === "solo" ? "个人赛" : "团队赛"}</span>
      <span>
        {x.count} {x.mode === "solo" ? "人" : "队"}
      </span>
      <span>{date(x.start)}</span>
      <div className="row">
        <button
          className="link"
          onClick={() => visit(review ? "报名审核" : "赛事管理")}
        >
          {review ? "审核" : "管理"}
        </button>
        <button
          className="icon compact"
          aria-label={"更多操作 " + x.title}
          onClick={() => {
            tell("");
            show(true);
          }}
        >
          <Ellipsis />
        </button>
      </div>
      {more && (
        <Modal title={x.title} close={() => show(false)}>
          <button className="btn" onClick={() => visit("赛题")}>
            预览
          </button>
          <button className="btn" onClick={() => visit("报名审核")}>
            查看报名名单
          </button>
          {["已结束", "复现中"].includes(x.phase) && (
            <button className="btn" onClick={() => visit("积分榜")}>
              成绩导出
            </button>
          )}
          {s.rights[2] && (
            <button className="btn" onClick={() => act("duplicate")}>
              复制
            </button>
          )}
          {s.rights[10] && (
            <button
              className="btn danger"
              disabled={["比赛中", "封榜中"].includes(x.phase)}
              onClick={() => act("trash")}
            >
              删除
            </button>
          )}
          {msg && <p role="alert">{msg}</p>}
        </Modal>
      )}
    </div>
  );
}
