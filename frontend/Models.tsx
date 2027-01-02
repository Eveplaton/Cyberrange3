import { useEffect, useState } from "react";
import {
  Plus,
  Server,
  Cloud,
  CheckCircle2,
  ShieldCheck,
  PlugZap,
  Trash2,
} from "lucide-react";
import { api } from "./api";
import { Modal } from "./components/ui";
import "./design/models.css";

const labels = {
  ollama: "Ollama",
  local: "本地 · OpenAI 兼容",
  deepseek: "DeepSeek",
  api: "云端 · OpenAI 兼容",
};
type Kind = keyof typeof labels;
type Model = {
  id: number;
  kind: Kind;
  name: string;
  model: string;
  base: string;
  hasKey: boolean;
  healthy: number | null;
  tested: number | null;
  latency: number | null;
  revision: string;
};
type List = { items: Model[]; selected: number; bases: string[] };
type Draft = Pick<Model, "name" | "kind" | "model" | "base"> & {
  key: string;
  clearKey: boolean;
};
const root = "admin/models";
function initial(kind: Kind, bases: string[]): Draft {
  const base = {
    ollama: bases[0],
    local: bases[1],
    deepseek: "https://api.deepseek.com",
    api: "https://api.openai.com/v1",
  }[kind];
  return {
    name: "",
    kind,
    model: kind === "deepseek" ? "deepseek-flash" : "",
    base,
    key: "",
    clearKey: false,
  };
}
function refOf(m: Model) {
  return { id: m.id, revision: m.revision };
}
function isLocal(kind: Kind) {
  return kind === "ollama" || kind === "local";
}
export function Models() {
  const [data, load] = useState<List>(),
    [editor, edit] = useState<Model | null>(),
    [busy, setBusy] = useState(""),
    [message, tell] = useState(""),
    [error, warn] = useState("");
  async function refresh() {
    try {
      load(await api<List>(root));
    } catch (e) {
      warn((e as Error).message);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const current = data?.items.find((x) => x.id === data.selected);
  async function action(op: "select" | "test" | "delete", m?: Model) {
    if (busy) return;
    if (
      op === "delete" &&
      !confirm("删除「" + m?.name + "」及保存的密钥？此操作不可撤销。")
    )
      return;
    if (
      op === "select" &&
      !confirm(
        m
          ? "将 Wagner 切换到「" +
              m.name +
              "」？选手确认后，新问题与最近三轮对话会发送到该服务。"
          : "切换至离线提示？所有选手将暂停使用模型对话。",
      )
    )
      return;
    setBusy(op + String(m?.id));
    tell("");
    warn("");
    try {
      const result = await api<{ latency: number }>(
        root + "/" + op,
        m ? refOf(m) : { id: 0 },
      );
      tell(
        op === "test"
          ? m?.name + " 测试通过 · " + result.latency + " ms"
          : op === "delete"
            ? "已删除模型"
            : "已切换服务。新模型将在选手确认后接收问题。",
      );
    } catch (e) {
      warn((e as Error).message);
    } finally {
      await refresh();
      setBusy("");
    }
  }
  if (!data) return <p role="status">{error || "正在加载模型…"}</p>;
  return (
    <div className="modelHub">
      <section className="modelHero">
        <div>
          <small>WAGNER　 /　 当前对话服务</small>
          <h2>{current?.name || "离线提示"}</h2>
          <p>
            {current
              ? labels[current.kind] + " · " + current.model
              : "添加模型并通过测试后，即可设为默认对话服务。"}
          </p>
        </div>
        <div className="row">
          {current && (
            <button
              className="btn"
              disabled={!!busy}
              onClick={() => action("select")}
            >
              切换至离线
            </button>
          )}
          <button
            className="btn primary"
            disabled={!!busy}
            onClick={() => {
              edit(null);
              warn("");
              tell("");
            }}
          >
            <Plus />
            添加模型
          </button>
        </div>
      </section>
      <div className="between">
        <h3>模型列表 · {data.items.length}</h3>
        <button
          className="btn"
          onClick={() => {
            warn("");
            void refresh();
          }}
          disabled={!!busy}
        >
          刷新
        </button>
      </div>
      <div role="status" className={error ? "modelError" : "modelStatus"}>
        {error || message}
      </div>
      {!data.items.length && (
        <div className="modelEmpty">
          <PlugZap size={28} />
          <h3>还没有接入模型</h3>
          <p>本机已部署 Ollama 时，可直接读取模型列表。也可以使用云端 API。</p>
        </div>
      )}
      {data.items.map((m) => {
        const using = current?.id === m.id,
          env = m.id === -1;
        return (
          <div key={m.id} className="modelRow">
            <div className="modelName">
              <div className="row">
                {isLocal(m.kind) ? <Server /> : <Cloud />}
                <b>{m.name}</b>
                {using && <span className="badge">使用中</span>}
              </div>
              <small>
                {labels[m.kind]} · {m.model}
              </small>
              <small>{m.base}</small>
            </div>
            <div>
              <b className={m.healthy === 0 ? "modelError" : "modelStatus"}>
                {m.tested
                  ? m.healthy
                    ? "通过 · " + m.latency + " ms"
                    : "测试失败"
                  : env
                    ? "环境变量"
                    : "待测试"}
              </b>
              <small>
                {m.tested
                  ? new Date(m.tested * 1000).toLocaleString()
                  : env
                    ? "只读配置"
                    : "尚未调用"}
              </small>
              <small>{m.hasKey ? "密钥已配置" : "无密钥"}</small>
            </div>
            <div className="row modelOps">
              <button
                className="btn"
                disabled={!!busy}
                onClick={() => action("test", m)}
              >
                {busy === "test" + m.id ? "测试中…" : "测试连接"}
              </button>
              {!using && (
                <button
                  className="btn"
                  disabled={!!busy || (!env && !m.healthy)}
                  onClick={() => action("select", m)}
                >
                  设为默认
                </button>
              )}
              {!env && !using && (
                <>
                  <button
                    className="btn"
                    disabled={!!busy}
                    onClick={() => edit(m)}
                  >
                    编辑
                  </button>
                  <button
                    className="icon modelError"
                    aria-label={"删除 " + m.name}
                    disabled={!!busy}
                    onClick={() => action("delete", m)}
                  >
                    <Trash2 />
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
      <p className="modelNote">
        <ShieldCheck />
        测试会发送简短的固定问题，云端可能计费。编辑或删除使用中的模型前，请先切换服务。连接失败时仅提供离线提示。
      </p>
      {editor !== undefined && (
        <Editor
          bases={data.bases}
          model={editor}
          close={() => edit(undefined)}
          saved={() => {
            edit(undefined);
            tell("已保存，请测试连接后设为默认");
            warn("");
            void refresh();
          }}
        />
      )}
    </div>
  );
}
function Editor({
  model,
  bases,
  close,
  saved,
}: {
  model: Model | null;
  bases: string[];
  close: () => void;
  saved: () => void;
}) {
  const [draft, set] = useState<Draft>(() =>
    model
      ? {
          name: model.name,
          kind: model.kind,
          model: model.model,
          base: model.base,
          key: "",
          clearKey: false,
        }
      : initial("ollama", bases),
  );
  const [busy, lock] = useState(false),
    [error, warn] = useState(""),
    [found, show] = useState<string[]>([]);
  const local = isLocal(draft.kind);
  const keep =
    !!model?.hasKey &&
    model.base === draft.base.trim().replace(/\/+$/, "") &&
    model.kind === draft.kind;
  async function run(discover: boolean) {
    lock(true);
    warn("");
    try {
      if (discover) {
        const names = await api<string[]>(root + "/discover", {
          kind: draft.kind,
          base: draft.base,
        });
        show(names);
        if (!names.length) warn("服务未返回已安装的模型");
      } else {
        await api(root + "/save", { ...draft, ...(model ? refOf(model) : {}) });
        saved();
      }
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <Modal title={model ? "编辑模型" : "添加模型"} close={close}>
      <form
        className="modelForm"
        onSubmit={(e) => {
          e.preventDefault();
          void run(false);
        }}
      >
        <fieldset disabled={busy}>
          <label>
            接入方式
            <select
              value={draft.kind}
              onChange={(e) => {
                set({
                  ...initial(e.target.value as Kind, bases),
                  name: draft.name,
                });
                show([]);
                warn("");
              }}
            >
              {(Object.keys(labels) as Kind[]).map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            显示名称
            <input
              required
              maxLength={32}
              value={draft.name}
              placeholder="选手可见，如 校内 Qwen"
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            服务地址
            {local ? (
              <select
                value={draft.base}
                onChange={(e) => {
                  set({
                    ...draft,
                    base: e.target.value,
                    key: "",
                    clearKey: false,
                  });
                  show([]);
                }}
              >
                {bases.map((url) => (
                  <option key={url}>{url}</option>
                ))}
              </select>
            ) : (
              <input
                type="url"
                required
                value={draft.base}
                readOnly={draft.kind === "deepseek"}
                onChange={(e) =>
                  set({ ...draft, base: e.target.value, key: "" })
                }
              />
            )}
          </label>
          <small>
            {local
              ? "地址相对于后端。其他内网地址需在服务器 WAGNER_LOCAL_BASES 中授权。"
              : "填写 HTTPS 基础地址，系统会自动追加 /chat/completions。"}
          </small>
          {local && (
            <button type="button" className="btn" onClick={() => run(true)}>
              {busy ? "请稍候…" : "读取模型列表"}
            </button>
          )}
          {found.length > 0 && (
            <label>
              已发现模型
              <select
                value={found.includes(draft.model) ? draft.model : ""}
                onChange={(e) => set({ ...draft, model: e.target.value })}
              >
                <option value="" disabled>
                  请选择
                </option>
                {found.map((id) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            模型 ID
            <input
              required
              maxLength={128}
              value={draft.model}
              placeholder={
                draft.kind === "ollama"
                  ? "qwen2.5-coder:7b"
                  : "服务商提供的模型标识"
              }
              onChange={(e) => set({ ...draft, model: e.target.value })}
            />
          </label>
          <label>
            API Key{local ? "（可选）" : ""}
            <input
              type="password"
              autoComplete="new-password"
              maxLength={1024}
              required={!local && !keep}
              value={draft.key}
              placeholder={keep ? "留空保留原密钥" : "只保存到服务端"}
              onChange={(e) =>
                set({ ...draft, key: e.target.value, clearKey: false })
              }
            />
          </label>
          {keep && local && !draft.key && (
            <label>
              <input
                type="checkbox"
                checked={draft.clearKey}
                onChange={(e) => set({ ...draft, clearKey: e.target.checked })}
              />
              移除原密钥
            </label>
          )}
          <small>更换服务或地址后需重新输入密钥。保存不会自动切换模型。</small>
          {error && (
            <div className="modelError" role="alert">
              {error}
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={close}>
              取消
            </button>
            <button type="submit" className="btn primary">
              保存模型
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
