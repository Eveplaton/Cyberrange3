import { useEffect, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import { api, upload, fileURL, type Asset, type ArenaProps } from "./api";
import { Paperclip, BookOpen, ArrowUpRight } from "lucide-react";
type Question = {
  id: number;
  creator: string;
  version: number;
  state: string;
  kind?: string;
  publicVersion: number | null;
  usedPublicly: boolean;
  canPublish: boolean;
  editable: boolean;
  uses: number;
  canTrash: boolean;
  linked: { id: number; title: string; version: number }[];
  title: string;
  category: string;
  difficulty: string;
  tags: string;
  prompt: string;
  sample: string;
  points: number;
  files: Asset[];
  updated: number;
};
export function Preview({ text }: { text: string }) {
  return (
    <div className="preview">
      <Markdown
        skipHtml
        disallowedElements={["img", "iframe", "script"]}
        components={{ a: ({ children }) => <>{children}</> }}
      >
        {text}
      </Markdown>
    </div>
  );
}
export function Files({
  files = [],
  event = 0,
}: {
  files?: Asset[];
  event?: number;
}) {
  return (
    <div className="materials">
      {files.map((f) => (
        <a key={f.id} href={fileURL(f.id, event)}>
          <Paperclip size={15} />
          {f.name} · {Math.ceil(f.size / 1024)} KB
        </a>
      ))}
    </div>
  );
}
export function Attach({
  initial = [],
  event = 0,
}: {
  initial?: Asset[];
  event?: number;
}) {
  const [files, set] = useState(initial),
    [msg, tell] = useState(""),
    [busy, lock] = useState(false);
  async function add(list: File[], replace = -1) {
    if (busy) return;
    if (files.length + list.length - (replace >= 0 ? 1 : 0) > 5)
      return tell("最多 5 个附件");
    lock(true);
    tell("上传中…");
    try {
      const next = [...files];
      for (const file of list) {
        const asset = await upload(file, event);
        if (replace >= 0) next[replace] = asset;
        else next.push(asset);
      }
      set(next);
      tell("");
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <fieldset
      className="attachments"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        add(Array.from(e.dataTransfer.files));
      }}
    >
      <legend>题目附件 · {files.length}/5</legend>
      <small>
        拖放或点击上传，每个文件最多 30 MB。支持 ZIP、PDF、TXT、CSV、PNG、JPG 和
        PCAP。
      </small>
      <input
        type="file"
        multiple
        disabled={busy}
        aria-label="上传附件"
        onChange={(e) => {
          add(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      {busy && <input required className="pending" aria-label="等待上传" />}
      {files.map((f, i) => (
        <div key={f.id} className="toolbar">
          <input type="hidden" name="assets" value={f.id} />
          <label>
            文件名
            <input
              name="filenames"
              required
              maxLength={128}
              value={f.name}
              readOnly={busy}
              onChange={(e) =>
                set(
                  files.map((x) =>
                    x.id === f.id ? { ...x, name: e.target.value } : x,
                  ),
                )
              }
            />
          </label>
          <small>
            {f.name} · {Math.ceil(f.size / 1024)} KB
          </small>
          <label>
            替换
            <input
              type="file"
              hidden
              disabled={busy}
              onChange={(e) => {
                if (e.target.files?.length) add([e.target.files[0]], i);
              }}
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => set(files.filter((x) => x !== f))}
          >
            移除
          </button>
        </div>
      ))}
      <div role="status">{msg}</div>
    </fieldset>
  );
}

function Edit({
  item,
  close,
}: {
  item?: Question;
  close: (reload?: boolean) => void;
}) {
  const [msg, tell] = useState(""),
    [text, set] = useState(item?.prompt || ""),
    [kind, kindSet] = useState(item?.kind || ""),
    [saving, lock] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    lock(true);
    try {
      await api("v1/bank", {
        ...Object.fromEntries(form),
        files: form.getAll("assets"),
        filenames: form.getAll("filenames"),
        id: item?.id,
        version: item?.version,
      });
      close(true);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="shade taskSheet">
      <form role="dialog" onSubmit={save}>
        <button type="button" className="close" onClick={() => close()}>
          ×
        </button>
        <h2>{item ? "编辑公共题目" : "新建公共题目"}</h2>
        <input
          name="title"
          placeholder="题目名称"
          required
          maxLength={100}
          defaultValue={item?.title}
        />
        <div className="fields">
          <input
            name="category"
            required
            maxLength={32}
            placeholder="分类"
            defaultValue={item?.category}
          />
          <select name="difficulty" defaultValue={item?.difficulty || "中等"}>
            {["入门", "简单", "中等", "困难", "专家"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <label>
            分值
            <input
              name="points"
              type="number"
              min={1}
              max={10000}
              defaultValue={item?.points || 100}
              required
            />
          </label>
          <select name="state" defaultValue={item?.state || "可用"}>
            {["草稿", "可用", "已归档"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <input
          name="tags"
          maxLength={100}
          placeholder="标签，以空格分隔"
          defaultValue={item?.tags}
        />
        <textarea
          name="prompt"
          placeholder="题面 · Markdown"
          required
          maxLength={5000}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <details>
          <summary>预览题面</summary>
          <Preview text={text} />
        </details>
        <textarea
          name="sample"
          maxLength={5000}
          placeholder="提示或示例（选填）"
          defaultValue={item?.sample}
        />
        <label>
          教学应用
          <select
            name="kind"
            value={kind}
            onChange={(e) => kindSet(e.target.value)}
          >
            <option value="">静态题</option>
            <option value="logs">Docker · 日志分析实验室</option>
            <option value="config">Docker · 安全配置检查</option>
            <option value="cards">Web · 算式工坊</option>
            <option value="jugs">Web · 精确一升</option>
            <option value="grid">Web · 九宫信标</option>
            <option value="timeline">Docker · 事件时间线还原</option>
          </select>
        </label>
        {!kind && (
          <input
            type="password"
            name="answer"
            placeholder={item ? "留空沿用原答案" : "标准答案"}
            required={!item || !!item.kind}
            maxLength={512}
            autoComplete="new-password"
          />
        )}
        <Attach initial={item?.files} />
        {msg && <p role="alert">{msg}</p>}
        <button className="green" disabled={saving}>
          保存题目
        </button>
      </form>
    </div>
  );
}

export function Library({
  arena,
  practice = false,
}: {
  arena?: ArenaProps;
  practice?: boolean;
}) {
  const [all, set] = useState<Question[]>([]),
    [query, search] = useState(""),
    [state, filter] = useState(""),
    [editing, edit] = useState<Question | null | undefined>(),
    [chosen, choose] = useState<number[]>([]),
    [msg, tell] = useState(""),
    [loading, wait] = useState(true);
  function load() {
    wait(true);
    api<Question[]>("v1/bank")
      .then(set)
      .catch((e) => tell(e.message))
      .finally(() => wait(false));
  }
  useEffect(load, []);
  const g = arena?.g;
  const visible = all.filter(
    (q) =>
      (!practice ||
        (q.canPublish && (q.state === "可用" || q.publicVersion))) &&
      (!arena || q.state === "可用") &&
      (!state || q.state === state) &&
      [q.title, q.tags, q.creator, q.difficulty, q.category]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const selected = all.filter((q) => chosen.includes(q.id));
  async function batch(action: string, questions = selected) {
    const category = action === "category" ? prompt("输入新分类") : undefined;
    if (action === "category" && !category) return;
    if (
      action !== "category" &&
      !confirm(
        (action === "trash"
          ? "移入回收站并下架练习，保留赛事引用"
          : action === "archive"
            ? "归档并下架练习"
            : "复制为独立草稿") +
          " · " +
          questions.length +
          " 题 · " +
          questions.reduce((n, q) => n + q.uses, 0) +
          " 次赛事引用",
      )
    )
      return;
    const rows = questions.map((q) => ({
      id: q.id,
      version: q.version,
      confirm:
        action === "trash" && q.publicVersion
          ? prompt("将下架练习并回收实例，输入标题确认：" + q.title)
          : undefined,
    }));
    if (rows.some((x) => x.confirm === null)) return;
    try {
      tell(await api<string>("v1/bank/batch", { rows, category, action }));
      choose([]);
      load();
    } catch (e) {
      tell((e as Error).message);
    }
  }
  async function release(q: Question, online: boolean) {
    if (
      !confirm(
        online
          ? "发布后此题不可再用于正式比赛，确认发布当前版本？"
          : "下架并回收正在运行的练习环境？",
      )
    )
      return;
    try {
      tell(
        await api<string>("practice/" + q.id + "/publish", {
          online,
          version: q.version,
        }),
      );
      load();
    } catch (e) {
      tell((e as Error).message);
    }
  }
  async function transfer(data: object) {
    try {
      const result = await api<string>("v1/bank/" + g?.id + "/transfer", data);
      tell(result);
      choose([]);
      await arena?.refresh();
      load();
    } catch (e) {
      tell((e as Error).message);
    }
  }
  return (
    <div className="library">
      <div className="toolbar">
        <input
          value={query}
          aria-label="搜索题库"
          placeholder="搜索题目、分类、难度、标签或作者"
          onChange={(e) => search(e.target.value)}
        />
        {!g && (
          <select value={state} onChange={(e) => filter(e.target.value)}>
            <option value="">所有状态</option>
            <option>可用</option>
            <option>草稿</option>
            <option>已归档</option>
          </select>
        )}
        {g ? (
          <button
            className="green"
            disabled={!chosen.length}
            onClick={() =>
              transfer({
                items: all
                  .filter((q) => chosen.includes(q.id))
                  .map(({ id, version }) => ({ id, version })),
              })
            }
          >
            选入比赛 ({chosen.length})
          </button>
        ) : (
          <button className="green" onClick={() => edit(null)}>
            ＋ 新建公共题目
          </button>
        )}
      </div>
      {!g && selected.length > 0 && (
        <div className="rail34">
          <small>已选 {chosen.length} 题</small>
          <button onClick={() => batch("category")}>分类</button>
          <button onClick={() => batch("archive")}>归档</button>
          {selected.every((q) => q.canTrash) && (
            <button onClick={() => batch("trash")}>批量删除</button>
          )}
          <button onClick={() => choose([])}>清空选择</button>
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
      {loading
        ? "加载中…"
        : !visible.length && (
            <div className="empty">
              <BookOpen />
              暂无匹配的题目
            </div>
          )}
      {visible.map((q) => {
        const source =
          g && Object.entries(g.origins).find(([, v]) => v[0] === q.id);
        const task = source && g?.tasks.find((t) => t[5] === Number(source[0]));
        return (
          <article key={q.id}>
            {((g && !source) || (!g && q.editable && !practice)) && (
              <label>
                <input
                  aria-label={"选择" + q.title}
                  type="checkbox"
                  disabled={!!g && q.usedPublicly}
                  checked={chosen.includes(q.id)}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...chosen, q.id]
                        : chosen.filter((i) => i !== q.id),
                    )
                  }
                />
              </label>
            )}
            <strong>{q.title}</strong>
            {q.kind && <small>Docker</small>}
            {q.usedPublicly && (
              <small>
                {q.publicVersion ? "练习 v" + q.publicVersion : "已下架"} ·
                不可选赛
              </small>
            )}
            <small>
              {q.category} · {q.difficulty} · {q.points} 分
            </small>
            <b>{source ? "已选入" : q.state}</b>
            {!g && !practice && q.editable && (
              <button onClick={() => batch("copy", [q])}>复制</button>
            )}
            {!g && !practice && q.canTrash && (
              <button className="danger" onClick={() => batch("trash", [q])}>
                删除
              </button>
            )}
            {!g && q.editable && <button onClick={() => edit(q)}>编辑</button>}
            {!g &&
              q.canPublish &&
              q.state === "可用" &&
              q.publicVersion !== q.version && (
                <button onClick={() => release(q, true)}>
                  {q.publicVersion ? "更新练习" : "发布练习"}
                </button>
              )}
            {!g && q.canPublish && q.publicVersion && (
              <button onClick={() => release(q, false)}>下架</button>
            )}
            <details className="wide">
              <summary>
                版本 {q.version}　{q.creator}　引用 {q.uses} 次　
                {q.files.length} 个附件
              </summary>
              <small>
                {q.tags}　{new Date(q.updated * 1000).toLocaleString()}
              </small>
              {q.linked?.map((x) => (
                <p key={x.id}>
                  关联赛事 · {x.title} · v{x.version}
                </p>
              ))}
              {q.kind && <small>镜像应用 · {q.kind}</small>}
              <Preview text={q.prompt} />
              <pre>{q.sample}</pre>
              <Files files={q.files} />
              {task && source && (
                <>
                  <h3>本场副本 · 版本 {source[1][1]}</h3>
                  <p>
                    {task[1]} · {task[0]} · {task[2]} 分
                  </p>
                  <Preview text={task[3]} />
                  <pre>{task[4]}</pre>
                  <Files files={g?.materials[task[5]]} event={g?.id} />
                  <button
                    onClick={() =>
                      confirm("覆盖本场题面、答案、附件与分值？") &&
                      transfer({
                        items: [
                          { id: q.id, version: q.version, task: task[5] },
                        ],
                      })
                    }
                  >
                    同步题库版本 <ArrowUpRight size={16} />
                  </button>
                </>
              )}
            </details>
          </article>
        );
      })}
      {g && (
        <details>
          <summary>将本场题目另存为公共题库草稿</summary>
          {g.tasks.map((t) => (
            <button key={t[5]} onClick={() => transfer({ save: t[5] })}>
              {t[1]} · 另存为草稿
            </button>
          ))}
        </details>
      )}
      {editing !== undefined && (
        <Edit
          item={editing || undefined}
          close={(reload) => {
            edit(undefined);
            if (reload) load();
          }}
        />
      )}
    </div>
  );
}
