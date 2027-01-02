import Orb, { reactTo } from "./Orb";
import { useVoice, speak, stopVoice, hello } from "./voice";
import { useEffect, useRef, useState } from "react";

import {
  ArrowUp,
  BookOpen,
  ClipboardCheck,
  History,
  Lightbulb,
  Maximize2,
  Plus,
  Route,
  Sparkles,
  Square,
  Trash2,
  X,
  MessageSquare,
} from "lucide-react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import math from "remark-math";
import katex from "rehype-katex";

import "./design/wagner.css";
import { api } from "./api";

type Scope = { item?: number; version?: number };
type Chat = Scope & { key: string; title: string };
type State = {
  provider?: string;
  destination?: string;
  revision?: string;
  thinking?: boolean;
  chats: Chat[];
  enabled: boolean;
  left: number;
};
type Message = { role: "user" | "assistant"; content: string };
const starters = [
  [
    BookOpen,
    "概念讲解",
    "请用一个生活中的例子解释 HTTP 状态码，并给我一道自检题。",
  ],
  [Route, "学习计划", "每天有 30 分钟，如何在一周内掌握日志阅读的基础？"],
  [Lightbulb, "梳理思路", "如何把一道陌生的练习拆成几个可以验证的小问题？"],
  [ClipboardCheck, "练习复盘", "请用三个问题引导我复盘刚完成的练习。"],
] as const;
const scoped = [
  "这类练习需要了解什么基础概念？",
  "请帮我列出短时间练习计划。",
  "我卡住了，先问我一个问题，帮我理清思路。",
  "请引导我检查刚才的判断依据。",
];
export default function Wagner({
  item,
  version,
  close,
}: Scope & { close?: () => void }) {
  const voice = useVoice();
  useEffect(() => {
    window.speechSynthesis?.getVoices();
    return () => stopVoice();
  }, []);

  const [info, setInfo] = useState<State>(),
    [messages, setMessages] = useState<Message[]>([]),
    [chat, setChat] = useState<Chat>(),
    [draft, setDraft] = useState(""),
    [notice, say] = useState(""),
    [busy, setBusy] = useState(false),
    [deep, setDeep] = useState(false),
    [consent, permit] = useState(false),
    [history, view] = useState(false),
    [loading, wait] = useState(true);
  const active = useRef<AbortController | null>(null),
    scroll = useRef<HTMLDivElement>(null),
    box = useRef<HTMLTextAreaElement>(null),
    seq = useRef(0);
  const scope = chat ?? { item, version };
  const chats =
    info?.chats.filter(
      (x) => !close || (x.item === item && x.version === version),
    ) ?? [];
  const disabled = busy || loading;
  const online = info?.enabled && info.left > 0;
  function jump(key?: string) {
    if (!close)
      window.history.replaceState(
        null,
        "",
        "#/wagner" + (key ? "/" + key : ""),
      );
  }
  async function select(next?: Chat) {
    const n = ++seq.current;
    view(false);
    say("");
    setDraft("");
    setMessages([]);
    setChat(undefined);
    wait(true);
    try {
      if (next) {
        const result = await api<{ messages: Message[] }>(
          "wagner/history?key=" + next.key,
        );
        if (n !== seq.current) return;
        setChat(next);
        setMessages(result.messages);
      }
      jump(next?.key);
    } catch (e) {
      if (n === seq.current) say((e as Error).message);
    } finally {
      if (n === seq.current) wait(false);
    }
  }
  useEffect(() => {
    const n = ++seq.current;
    api<State>("wagner/history")
      .then((data) => {
        if (n !== seq.current) return;
        setInfo(data);
        const current = data.chats.find((x) =>
          close
            ? x.item === item && x.version === version
            : x.key === location.hash.split("/")[2],
        );
        if (current) void select(current);
        else wait(false);
      })
      .catch((e) => {
        if (n === seq.current) {
          say(e.message);
          wait(false);
        }
      });
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && close) close();
    };
    document.addEventListener("keydown", escape);
    return () => {
      seq.current++;
      active.current?.abort();
      document.removeEventListener("keydown", escape);
    };
  }, [item, version]);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages, notice]);
  async function remove(x: Chat) {
    if (!confirm("删除这段对话及其全部消息？")) return;
    try {
      await api("wagner/delete", { key: x.key });
      setInfo(
        (s) => s && { ...s, chats: s.chats.filter((t) => t.key !== x.key) },
      );
      if (x.key === chat?.key) void select();
    } catch (e) {
      say((e as Error).message);
    }
  }
  async function send() {
    const text = draft.trim();
    if (!text || disabled || !consent || !online || active.current) return;
    const ctl = new AbortController();
    active.current = ctl;
    stopVoice();
    reactTo("think");
    setBusy(true);
    say("");
    setDraft("");
    const next: Message[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    let answer = "",
      done = false;
    try {
      const res = await fetch("/api/wagner/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          item: scope.item,
          version: scope.version,
          key: chat?.key,
          revision: info?.revision,
          deep: info?.thinking && deep,
          consent,
        }),
        signal: ctl.signal,
      });
      if (!res.ok || !res.body) {
        const reason = (await res.json().catch(() => ({}))).detail;
        if (res.status === 409) {
          permit(false);
          setDeep(false);
          setInfo(await api<State>("wagner/history"));
        }
        throw Error(reason || "暂时无法连接");
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let raw = "";
      while (true) {
        const packet = await reader.read();
        if (packet.done) break;
        raw += packet.value;
        const lines = raw.split("\n");
        raw = lines.pop()!;
        for (const line of lines) {
          if (!line) continue;
          const data = JSON.parse(line);
          if (data.error || data.offline)
            throw Error(
              [data.error, data.offline && "离线提示 · " + data.offline]
                .filter(Boolean)
                .join("。"),
            );
          if (data.left !== undefined)
            setInfo((s) => s && { ...s, left: data.left });
          if (data.delta) {
            answer += data.delta;
            setMessages([...next, { role: "assistant", content: answer }]);
          }
          if (data.done) {
            reactTo("pulse");
            done = true;
            const saved = {
              key: data.done,
              item: scope.item,
              version: scope.version,
              title: chat?.title ?? text.slice(0, 28),
            };
            setChat(saved);
            jump(saved.key);
            setInfo(
              (s) =>
                s && {
                  ...s,
                  chats: [saved, ...s.chats.filter((x) => x.key !== saved.key)],
                },
            );
          }
        }
      }
      if (!done) throw Error("连接中断，请重试");
    } catch (e) {
      if (!done) {
        setMessages(messages);
        setDraft(text);
        say(ctl.signal.aborted ? "已停止生成" : (e as Error).message);
      }
    } finally {
      setBusy(false);
      active.current = null;
    }
  }
  const pane = (
    <section
      className={
        "wg " + (close ? "wgSide" : "wgPage") + (history ? " wgShow" : "")
      }
      aria-label="Wagner 学习助教"
    >
      <div className="wgHistory">
        <button disabled={disabled} onClick={() => select()}>
          <Plus size={17} />
          新建对话
        </button>
        <strong>最近对话</strong>
        {!chats.length && <small>还没有保存的对话</small>}
        {chats.map((x) => (
          <div key={x.key} className={chat?.key === x.key ? "chosen" : ""}>
            <button disabled={disabled} onClick={() => select(x)}>
              <MessageSquare size={15} />
              <span>
                {x.item ? "P" + x.item + " · " : ""}
                {x.title}
              </span>
            </button>
            <button
              disabled={disabled}
              aria-label="删除对话"
              onClick={() => remove(x)}
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
      <div className="wgBody">
        <div className="wgHead">
          <button
            className="wgMenu"
            aria-label="历史对话"
            aria-expanded={history}
            onClick={() => view(!history)}
          >
            <History size={18} />
          </button>
          <button
            className="wpVoice"
            title="听听 Wagner 的声音"
            aria-label={voice.text ? "停止朗读" : "播放问候"}
            onClick={() => (voice.text ? stopVoice() : speak(hello))}
          >
            {voice.text ? "■" : "♫"}
          </button>
          {!close && messages.length > 0 && (
            <div style={{ width: 32, height: 32 }}>
              <Orb phase={busy ? "think" : "idle"} />
            </div>
          )}
          <b>Wagner</b>
          {scope.item && (
            <a href={"#/practice/" + scope.item}>P{scope.item} ↗</a>
          )}
          <small>
            {info?.enabled
              ? (info.provider || "Wagner") + " · " + info.left + " 次"
              : info
                ? "离线提示"
                : ""}
          </small>
          {close && (
            <>
              <button
                aria-label="展开工作区"
                disabled={disabled}
                onClick={() => {
                  location.hash = "/wagner" + (chat ? "/" + chat.key : "");
                }}
              >
                <Maximize2 size={16} />
              </button>
              <button onClick={close} aria-label="关闭助教">
                <X size={18} />
              </button>
            </>
          )}
        </div>
        <div className="wgStream" ref={scroll}>
          {!messages.length && !loading && (
            <div className="wgIntro">
              {!close && (
                <div className="wpDesk">
                  <Orb phase={busy ? "think" : "idle"} />
                </div>
              )}
              <h2>{scope.item ? "一起理清这道题" : "今天想学点什么？"}</h2>
              <p>
                {online
                  ? "从一个问题开始，或选择下面的学习方向。"
                  : "选择一个方向，查看离线学习建议。"}
              </p>
              <div>
                {starters.map(([Icon, name, prompt], i) => (
                  <button
                    key={name}
                    onClick={() => {
                      if (!online) {
                        say(
                          [
                            "离线提示 · 先列出三个陌生术语，尝试用自己的话解释它们。",
                            "离线提示 · 把半小时分给阅读、练习和自测，每项十分钟。",
                            "离线提示 · 把已知条件与预期结果分开，标出缺少的信息。",
                            "离线提示 · 回忆关键判断，换个例子检查是否仍然成立。",
                          ][i],
                        );
                        return;
                      }
                      setDraft(scope.item ? scoped[i] : prompt);
                      box.current?.focus();
                    }}
                  >
                    <Icon size={19} />
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={"wgMsg " + m.role}>
              {m.role === "user" ? (
                <span>{m.content}</span>
              ) : (
                <>
                  <b>✦ Wagner</b>
                  {!busy && (
                    <button
                      className="wpVoice"
                      onClick={() => speak(m.content)}
                    >
                      {voice.text === m.content ? "停止朗读" : "朗读"}
                    </button>
                  )}
                  <Markdown
                    skipHtml
                    remarkPlugins={[gfm, math]}
                    rehypePlugins={[
                      [
                        katex,
                        {
                          trust: false,
                          maxExpand: 100,
                          maxSize: 10,
                          output: "mathml",
                        },
                      ],
                    ]}
                    disallowedElements={["img", "a", "input"]}
                    unwrapDisallowed
                  >
                    {m.content}
                  </Markdown>
                </>
              )}
            </div>
          ))}
          {voice.error && <small role="alert">{voice.error}</small>}
          {!busy && notice.startsWith("离线提示") && (
            <button onClick={() => speak(notice)}>
              {voice.text === notice ? "停止朗读" : "朗读提示"}
            </button>
          )}
          <div role="status">
            {loading
              ? "加载中…"
              : busy && messages.at(-1)?.role === "user"
                ? "Wagner 正在思考…"
                : notice}
          </div>
        </div>
        <div className="wgFoot">
          {online || busy ? (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={consent}
                  disabled={busy}
                  onChange={(e) => permit(e.target.checked)}
                />
                同意向 {info?.provider || "Wagner"}
                {info?.destination && "（" + info.destination + "）"}
                发送本次问题、最近三轮对话和学习阶段。对话保存在本站，可删除。
              </label>
              <div className="wgInput">
                <textarea
                  ref={box}
                  value={draft}
                  disabled={disabled}
                  placeholder="向 Wagner 提问，请勿输入密钥或 Flag"
                  maxLength={1200}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
                <div>
                  {info?.thinking ? (
                    <button
                      aria-pressed={deep}
                      disabled={disabled}
                      onClick={() => setDeep(!deep)}
                    >
                      <Sparkles size={15} />
                      {deep ? "深度思考" : "快速回答"}
                    </button>
                  ) : (
                    <small>流式回答</small>
                  )}
                  <small>{draft.length} / 1200</small>
                  <button
                    className="wgSend"
                    aria-label={busy ? "停止生成" : "发送问题"}
                    disabled={!busy && (!draft.trim() || !consent || loading)}
                    onClick={() => (busy ? active.current?.abort() : send())}
                  >
                    {busy ? <Square size={15} /> : <ArrowUp size={18} />}
                  </button>
                </div>
              </div>
              <small>AI 回答仅供参考。每天按 UTC 重置额度。</small>
            </>
          ) : (
            info && (
              <small>
                {info.enabled ? "今日额度已用完" : "服务器尚未启用对话模型"} ·
                可使用离线提示
              </small>
            )
          )}
        </div>
      </div>
    </section>
  );
  return pane;
}
