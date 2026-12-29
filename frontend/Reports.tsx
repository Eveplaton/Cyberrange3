import { useState, useEffect } from "react";
import { type ArenaProps, api, fileURL, upload, localTime } from "./api";
import { Preview } from "./Library";
import { Download, FileText } from "lucide-react";
type Version = {
  id: number;
  actor: string;
  body: string;
  pdf: string | null;
  status: string;
  note: string;
  at: number;
  until: number | null;
};
type Selection = { name: string; task: number };
const time = (n: number) => new Date(n * 1000).toLocaleString();
function Editor({
  g,
  refresh,
  task,
  name,
  close,
}: ArenaProps & Selection & { close: () => void }) {
  const [versions, init] = useState<Version[]>(),
    [body, edit] = useState(""),
    [pdf, setFile] = useState(""),
    [note, write] = useState(""),
    [until, extend] = useState(localTime(g.now + 86400)),
    [msg, tell] = useState(""),
    [busy, lock] = useState(false),
    [index, view] = useState(0);
  const path = "v1/reports/" + g.id;
  useEffect(() => {
    api<Version[]>(path + "?task=" + task + "&name=" + encodeURIComponent(name))
      .then((list) => {
        init(list);
        edit(list[0]?.body || "");
        setFile(list[0]?.pdf || "");
      })
      .catch((e) => tell(e.message));
  }, []);
  const last = versions?.[0],
    v = versions?.[index];
  const due = last?.until || Number(g.rule.ended) + g.rule.hours * 3600;
  const writable =
    !g.judge && index === 0 && last?.status !== "已通过" && g.now < due;
  async function save(status: string) {
    lock(true);
    try {
      await api(path, {
        version: last?.id || 0,
        name,
        task,
        status,
        body,
        pdf: pdf || null,
        note,
        until: Date.parse(until) / 1000,
      });
      await refresh();
      close();
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const current = writable ? pdf : v?.pdf;
  return (
    <div className="shade taskSheet">
      <form
        role="dialog"
        onSubmit={(e) => e.preventDefault()}
        className="report"
      >
        <button className="close" disabled={busy} type="button" onClick={close}>
          ×
        </button>
        <small>WRITEUP　/　{name}</small>
        <h2>{g.tasks.find((t) => t[5] === task)?.[1]}</h2>
        {versions && (
          <>
            <p>截止 {time(due)}　·　独立评审，不改变竞赛积分</p>
            {versions.length > 0 && (
              <select
                aria-label="报告历史版本"
                value={index}
                onChange={(e) => view(Number(e.target.value))}
              >
                {versions.map((it, i) => (
                  <option key={it.id} value={i}>
                    {it.status} · {it.actor} · {time(it.at)}
                  </option>
                ))}
              </select>
            )}
            {v?.note && <article>评语　{v.note}</article>}
            {writable && (
              <>
                {!pdf && (
                  <textarea
                    className="writing"
                    placeholder="撰写解题思路，支持 Markdown"
                    maxLength={50000}
                    value={body}
                    onChange={(e) => edit(e.target.value)}
                  />
                )}
                {!body.trim() && (
                  <label>
                    PDF（≤10 MB）
                    <input
                      type="file"
                      accept=".pdf"
                      disabled={busy}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        lock(true);
                        try {
                          const a = await upload(f, g.id, true);
                          setFile(a.id);
                          edit("");
                          tell("已上传 " + a.name + "，请保存或提交");
                        } catch (e) {
                          tell((e as Error).message);
                        } finally {
                          lock(false);
                        }
                      }}
                    />
                  </label>
                )}
                {pdf && (
                  <button type="button" onClick={() => setFile("")}>
                    移除 PDF
                  </button>
                )}
              </>
            )}
            {current ? (
              current === v?.pdf && (
                <>
                  <a href={fileURL(current, g.id)}>下载 PDF</a>
                  <iframe
                    title="报告预览"
                    src={fileURL(current, g.id) + "&preview=true"}
                  />
                </>
              )
            ) : (
              <Preview text={writable ? body : v?.body || ""} />
            )}
            {writable && (
              <div className="toolbar">
                {last?.status !== "待评审" && (
                  <button disabled={busy} onClick={() => save("草稿")}>
                    保存草稿
                  </button>
                )}
                {g.captain ? (
                  <button
                    className="green"
                    disabled={busy}
                    onClick={() => save("待评审")}
                  >
                    提交评审
                  </button>
                ) : (
                  <small>由队长提交正式版本</small>
                )}
              </div>
            )}
            {g.judge && index === 0 && last?.status === "待评审" && (
              <>
                <textarea
                  placeholder="评审意见，退回时必填"
                  maxLength={2000}
                  value={note}
                  onChange={(e) => write(e.target.value)}
                />
                <label>
                  补交截止
                  <input
                    type="datetime-local"
                    value={until}
                    onChange={(e) => extend(e.target.value)}
                  />
                </label>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => save("已退回")}
                >
                  退回修改
                </button>
                <button
                  className="green"
                  disabled={busy}
                  onClick={() => save("已通过")}
                >
                  评审通过
                </button>
              </>
            )}
          </>
        )}
        <p role="status">{msg}</p>
      </form>
    </div>
  );
}
export function Reports({ g, refresh }: ArenaProps) {
  const [target, show] = useState<Selection>(),
    [query, set] = useState(""),
    [status, filter] = useState("");
  const rows = g.judge
    ? g.papers
    : g.solved.map(
        (task) =>
          g.papers.find((p) => p.task === task) || {
            task,
            name: g.me!,
            status: "待提交",
            note: "",
          },
      );
  const list = rows
    .map((p) => ({ ...p, title: g.tasks.find((t) => t[5] === p.task)?.[1] }))
    .filter(
      (p) =>
        (!status || p.status === status) &&
        (p.title + " " + p.name).includes(query),
    );
  return (
    <div className="panel reports">
      <div className="toolbar">
        <h2>{g.judge ? "报告评审" : "我的解题报告"}</h2>
        <small>
          截止 {time(Number(g.rule.ended) + g.rule.hours * 3600)} · 不计入总分
        </small>
      </div>
      <div className="toolbar">
        <input
          placeholder="搜索题目或参赛单位"
          value={query}
          onChange={(e) => set(e.target.value)}
        />
        <select value={status} onChange={(e) => filter(e.target.value)}>
          <option value="">全部状态</option>
          {(g.judge
            ? ["待评审", "已退回", "已通过"]
            : ["待提交", "草稿", "待评审", "已退回", "已通过"]
          ).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        {g.judge &&
          rows.length > 0 &&
          ["task", "team"].map((k) => (
            <a key={k} href={"/api/v1/reports/" + g.id + "/export?group=" + k}>
              <Download size={15} />
              {k === "task" ? "按题打包" : "按参赛单位打包"}
            </a>
          ))}
      </div>
      {!list.length && (
        <div className="empty">
          <FileText />
          {g.judge ? "暂无匹配的报告" : "仅可提交正式比赛中解出的题目"}
        </div>
      )}
      {list.map((p) => (
        <article key={p.name + ":" + p.task}>
          <strong>{p.title}</strong>
          {p.name}
          <b>{p.status}</b>
          <button onClick={() => show(p)}>
            {g.judge ? "查看评审" : "打开报告"}
          </button>
          {p.note && <small className="wide">{p.note}</small>}
        </article>
      ))}
      {target && (
        <Editor
          {...target}
          g={g}
          refresh={refresh}
          close={() => show(undefined)}
        />
      )}
    </div>
  );
}
