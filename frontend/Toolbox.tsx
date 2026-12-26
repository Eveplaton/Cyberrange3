import { useState, useEffect } from "react";
import {
  Star,
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Trash2,
  Plus,
} from "lucide-react";
const groups = {
  编码转换: [
    "Base64",
    "Base32",
    "Hex",
    "URL",
    "Unicode",
    "ASCII",
    "二进制",
    "HTML 实体",
    "摩斯电码",
    "进制转换",
  ],
  古典密码: ["凯撒密码", "维吉尼亚密码", "栅栏密码", "ROT13", "Atbash"],
  摘要校验: ["MD5", "SHA-1", "SHA-256", "SHA-512", "摘要比较"],
  数据处理: [
    "JSON",
    "JWT 查看",
    "时间戳",
    "正则匹配",
    "文本对比",
    "文本反转",
    "按行去重",
    "字符统计",
    "UUID",
    "二维码",
  ],
};
type Step = { tool: string; reverse: boolean; key: string };
const make = (tool: string): Step => ({
  tool,
  reverse: false,
  key: defaults[tool] ?? "",
});
const defaults: Record<string, string> = {
  凯撒密码: "3",
  维吉尼亚密码: "KEY",
  栅栏密码: "3",
  摘要比较: "",
  文本对比: "",
  正则匹配: "[0-9]+",
};
const tips: Record<string, string> = {
  凯撒密码: "按已知偏移量移动英文字母，保留大小写。",
  维吉尼亚密码: "逐个字母使用已知的英文密钥，跳过标点和空格。",
  栅栏密码: "按指定栏数沿 Z 形路线排列字符，再逐栏读取。",
  "JWT 查看": "仅读取头部和载荷，未验证签名。请勿输入真实登录令牌。",
  进制转换: "输入十进制整数或使用 0b、0o、0x 前缀。",
  时间戳: "ISO 日期时间与 Unix 秒数互转，输出采用 UTC。",
  正则匹配: "输入匹配表达式，无需斜杠。逐行显示匹配结果。",
  摩斯电码: "支持英文字母与数字，空格分隔字母，斜杠分隔单词。",
  文本对比: "逐行对照两个文本，显示不同的行。",
  二维码: "生成二维码或选择本机图片识别，不会自动打开链接。",
  ASCII: "使用空格分隔 0 到 127 的十进制数。",
  二进制: "每个 UTF-8 字节用八位二进制表示，空格分隔。",
  "HTML 实体": "支持数字实体与 amp、lt、gt、quot、apos。",
  ROT13: "将英文字母平移 13 位，再执行一次可还原。",
  Atbash: "将英文字母按字母表倒序映射，如 A 与 Z 互换。",
};
const examples: Record<string, string> = {
  进制转换: "0xFF",
  JSON: '{"team":"Mint","score":120}',
  时间戳: "2026-01-01T00:00:00Z",
  按行去重: "Web\nMisc\nWeb",
  正则匹配: "Team 12 · 500 pts",
  "JWT 查看": "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkZW1vIn0.demo",
  "HTML 实体": "<p>Cyberrange</p>",
  URL: "训练 / Web",
};
const choices = Object.values(groups).flat();
const fileHash = (t: string) => groups["摘要校验"].slice(0, 4).includes(t);
const favKey = "cyberrange.toolbox.favorites";
function favorites(): string[] {
  try {
    const a = JSON.parse(localStorage.getItem(favKey) || "[]");
    return choices.filter((t) => Array.isArray(a) && a.includes(t));
  } catch {
    return [];
  }
}
export default function Toolbox({ compact = false }: { compact?: boolean }) {
  const [steps, set] = useState([make("Base64")]),
    [input, write] = useState(""),
    [out, result] = useState<string[]>([]),
    [error, fail] = useState(""),
    [auto, toggle] = useState(true),
    [run, go] = useState(0),
    [query, search] = useState(""),
    [fav, save] = useState(favorites),
    [file, attach] = useState<File>(),
    [qr, image] = useState(""),
    [note, tell] = useState("");
  const first = steps[0],
    last = steps.at(-1)!,
    output = out.at(-1) ?? "";
  function choose(t: string) {
    attach(undefined);
    set([make(t)]);
  }
  function update(i: number, p: Partial<Step>) {
    if (i === 0) attach(undefined);
    set(steps.map((x, j) => (j === i ? { ...x, ...p } : x)));
  }
  function move(i: number, j: number) {
    const a = [...steps];
    [a[i], a[j]] = [a[j], a[i]];
    attach(undefined);
    set(a);
  }
  function star(t: string) {
    const a = fav.includes(t) ? fav.filter((x) => x !== t) : [...fav, t];
    save(a);
    try {
      localStorage.setItem(favKey, JSON.stringify(a));
    } catch {}
  }
  useEffect(() => {
    go(0);
    result([]);
    fail("");
    image("");
    tell("");
  }, [steps, input, file]);
  useEffect(() => {
    if (!input && !file && first.tool !== "UUID") return;
    if (!auto && !run) return;
    let live = true,
      w: Worker | undefined,
      deadline: number;
    const start = setTimeout(
      () => {
        fail("");
        image("");
        tell("");
        w = new Worker(new URL("./tools.worker.ts", import.meta.url), {
          type: "module",
        });
        deadline = window.setTimeout(() => {
          w?.terminate();
          fail("处理超时，请缩小输入或简化步骤");
        }, 5000);
        w.onmessage = async (e) => {
          clearTimeout(deadline);
          w?.terminate();
          if (e.data.error) {
            fail(e.data.error);
            return;
          }
          result(e.data.outputs);
          if (last.tool === "二维码" && !last.reverse) {
            try {
              const QR = await import("qrcode");
              const url = await QR.toDataURL(e.data.outputs.at(-1), {
                width: 240,
              });
              if (live) image(url);
            } catch {
              if (live) fail("二维码内容过长");
            }
          }
        };
        w.onerror = () => {
          clearTimeout(deadline);
          fail("工具加载失败，请刷新页面");
        };
        w.postMessage({ steps, input, file });
      },
      auto ? 180 : 0,
    );
    return () => {
      live = false;
      clearTimeout(start);
      clearTimeout(deadline);
      w?.terminate();
    };
  }, [auto, steps, input, file, run]);
  const editor = (
    <>
      {steps.map(({ tool, reverse, key }, i) => {
        const pair =
          tool === "JSON"
            ? ["格式化", "压缩"]
            : tool === "时间戳"
              ? ["转秒数", "转日期"]
              : tool === "二维码"
                ? ["生成", "识别"]
                : choices.slice(0, 9).includes(tool)
                  ? ["编码", "解码"]
                  : groups["古典密码"].slice(0, 3).includes(tool)
                    ? ["加密", "解密"]
                    : null;
        return (
          <div key={i} className="stage33">
            <div className="bar33">
              <small>0{i + 1}</small>
              <select
                aria-label="选择工具"
                value={tool}
                onChange={(e) => update(i, make(e.target.value))}
              >
                {choices.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              {pair?.map((s, n) => (
                <button
                  className={reverse === !!n ? "active" : ""}
                  key={s}
                  onClick={() => update(i, { reverse: !!n })}
                >
                  {s}
                </button>
              ))}
              {i > 0 && (
                <button title="上移" onClick={() => move(i, i - 1)}>
                  <ArrowUp size={15} />
                </button>
              )}
              {i < steps.length - 1 && (
                <button title="下移" onClick={() => move(i, i + 1)}>
                  <ArrowDown size={15} />
                </button>
              )}
              {steps.length > 1 && (
                <button
                  title="移除步骤"
                  onClick={() => {
                    attach(undefined);
                    set(steps.filter((_, j) => j !== i));
                  }}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
            {Object.hasOwn(defaults, tool) && (
              <label>
                {tool === "凯撒密码"
                  ? "偏移量"
                  : tool === "维吉尼亚密码"
                    ? "已知密钥"
                    : tool === "栅栏密码"
                      ? "栏数"
                      : tool === "正则匹配"
                        ? "表达式"
                        : "对照内容"}
                <textarea
                  rows={tool === "文本对比" ? 3 : 1}
                  value={key}
                  onChange={(e) => update(i, { key: e.target.value })}
                />
              </label>
            )}
            <small>
              {tips[tool] ||
                (fileHash(tool)
                  ? "计算文本或本地文件的摘要，仅用于校验。"
                  : groups["编码转换"].includes(tool)
                    ? "按 UTF-8 文本转换，切换方向即可反向处理。"
                    : "处理结果仅保存在当前页面。")}
            </small>
            {out[i] && i + 1 < steps.length && (
              <details>
                <summary>查看中间结果</summary>
                <pre>{out[i]}</pre>
              </details>
            )}
          </div>
        );
      })}
      <div className="bar33">
        <button
          disabled={steps.length >= 8}
          onClick={() => set([...steps, make("Base64")])}
        >
          <Plus size={16} />
          添加步骤
        </button>
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={() => {
              go(0);
              toggle(!auto);
            }}
          />{" "}
          自动转换
        </label>
        <button className="green" onClick={() => go(run + 1)}>
          执行转换
        </button>
      </div>
    </>
  );
  return (
    <div className="tb33">
      {!compact && (
        <>
          <div className="eyebrow">CYBERRANGE　/　TOOLBOX</div>
          <h1>工具箱</h1>
        </>
      )}
      <div className="grid33">
        {!compact && (
          <div className="panel menu33">
            <input
              placeholder="搜索工具"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {Object.entries({ 我的收藏: fav, ...groups }).map(
              ([title, items]) => {
                const matches = items.filter((t) =>
                  t.toLowerCase().includes(query.trim().toLowerCase()),
                );
                return (
                  matches.length > 0 && (
                    <div key={title}>
                      <h4>{title}</h4>
                      {matches.map((t) => (
                        <div
                          className={first.tool === t ? "active" : ""}
                          key={t}
                        >
                          <button onClick={() => choose(t)}>{t}</button>
                          <button
                            aria-label={"收藏 " + t}
                            aria-pressed={fav.includes(t)}
                            onClick={() => star(t)}
                          >
                            <Star
                              size={14}
                              fill={fav.includes(t) ? "currentColor" : "none"}
                            />
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                );
              },
            )}
            {!choices.some((t) =>
              t.toLowerCase().includes(query.trim().toLowerCase()),
            ) && <p>未找到工具</p>}
          </div>
        )}
        <div className="panel work33">
          <div className="bar33">
            <strong>{compact ? "快捷工具箱" : first.tool}</strong>
            <small>本地处理 · 输入不上传</small>
          </div>
          <div className="bar33">
            <label htmlFor="source33">输入</label>
            <button
              onClick={() => {
                attach(undefined);
                update(0, { reverse: false });
                write(examples[first.tool] || "Cyberrange");
              }}
            >
              载入示例
            </button>
            <button
              onClick={() => {
                write("");
                attach(undefined);
                result([]);
                image("");
              }}
            >
              清空
            </button>
          </div>
          <textarea
            id="source33"
            spellCheck={false}
            rows={5}
            value={input}
            placeholder="输入或粘贴内容…"
            onChange={(e) => {
              attach(undefined);
              write(e.target.value);
            }}
          />
          {(fileHash(first.tool) ||
            (first.tool === "二维码" && first.reverse)) && (
            <label>
              选择本机文件（最多 32 MB）
              <input
                type="file"
                key={file?.name || first.tool}
                onChange={(e) => {
                  attach(e.target.files?.[0]);
                  write("");
                }}
              />
              {file?.name}
            </label>
          )}
          {editor}
          {error && <p role="alert">{error}</p>}
          <div className="bar33">
            <strong>输出</strong>
            <button
              disabled={!output}
              onClick={() => {
                attach(undefined);
                write(output);
              }}
            >
              用作输入
            </button>
            <button
              disabled={!output}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(output);
                  tell("已复制");
                } catch {
                  tell("请手动复制");
                }
              }}
            >
              <Copy size={15} />
              {note || "复制"}
            </button>
            <button
              disabled={!output}
              onClick={() => {
                const a = document.createElement("a");
                a.href =
                  qr ||
                  URL.createObjectURL(
                    new Blob([output], { type: "text/plain" }),
                  );
                a.download = qr ? "code.png" : "output.txt";
                a.click();
                if (!qr) setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              }}
            >
              <Download size={15} />
              下载
            </button>
          </div>
          {qr && <img src={qr} alt="生成的二维码" />}
          <textarea
            readOnly
            aria-label="输出"
            rows={5}
            value={output}
            placeholder="转换结果"
          />
        </div>
      </div>
    </div>
  );
}
