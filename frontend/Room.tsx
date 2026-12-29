import { MyLabs } from "./MyLabs";
import { ThemeToggle } from "./ThemeToggle";
import { useEffect, useState } from "react";
import { ArrowLeft, Box, Copy, Undo2, RotateCcw } from "lucide-react";
import { api } from "./api";
import "./room.css";

type Puzzle = {
  kind: string;
  title: string;
  expires: number;
  problem: {
    numbers?: number[];
    capacity?: number[];
    target?: number;
    grid?: string;
    material?: string;
  };
};
type Step = [number, number, string] | [number, number];
const glyph: Record<string, string> = {
  "+": "+",
  "-": "−",
  "*": "×",
  "/": "÷",
};
export function Room({ id }: { id: string }) {
  const [room, set] = useState<Puzzle>(),
    [steps, play] = useState<Step[]>([]),
    [first, pick] = useState(-1),
    [op, operation] = useState(""),
    [digits, write] = useState(""),
    [flag, win] = useState(""),
    [error, fail] = useState(""),
    [msg, tell] = useState(""),
    [busy, lock] = useState(false);
  const path = "rooms/" + id;
  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const r = await api<Puzzle>(path);
        if (!active) return;
        set(r);
        fail("");
        document.title = r.title + " · Cyberrange";
        write((prev) => prev || r.problem.grid || "");
      } catch (e) {
        if (active) {
          set(undefined);
          win("");
          fail((e as Error).message);
        }
      }
    }
    void read();
    const t = setInterval(read, 15000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [id]);
  if (!room)
    return (
      <main className="room">
        <p>{error ? "实例不可访问 · " + error : "正在连接独立环境…"}</p>
        <a href="#/practice">返回题库</a>
        <MyLabs />
      </main>
    );
  const { problem: p, title, expires } = room;
  let values = p.numbers || [],
    levels = [12, 0, 0];
  const history: string[] = [];
  for (const [a, b, o] of steps) {
    if (o) {
      const x = values[a],
        y = values[b];
      const z =
        o === "+" ? x + y : o === "-" ? x - y : o === "*" ? x * y : x / y;
      values = values.filter((_, i) => i !== a && i !== b).concat(z);
      history.push(fmt(x) + " " + glyph[o] + " " + fmt(y) + " = " + fmt(z));
    } else if (p.capacity) {
      const n = Math.min(levels[a], p.capacity[b] - levels[b]);
      levels[a] -= n;
      levels[b] += n;
      history.push("ABC"[a] + " → " + "ABC"[b] + "　" + n + " L");
    }
  }
  function fmt(n: number) {
    return String(Number(n.toFixed(5)));
  }
  function reset(s: Step[]) {
    play(s);
    pick(-1);
    operation("");
    tell("");
  }
  function choose(i: number) {
    if (first === i) {
      pick(-1);
      operation("");
      return;
    }
    if (first < 0) {
      pick(i);
      tell("");
      return;
    }
    if (p.numbers) {
      if (!op) {
        pick(i);
        return;
      }
      if (op === "/" && !values[i]) return tell("不能除以零");
      reset([...steps, [first, i, op]]);
    } else if (p.capacity) {
      if (!levels[first] || levels[i] >= p.capacity[i])
        return tell("来源已空或目标已满，请重新选择");
      reset([...steps, [first, i]]);
    }
  }
  async function check() {
    lock(true);
    tell("");
    try {
      const d = await api<{ flag: string | null }>(path + "/check", {
        value: p.grid ? digits : steps,
      });
      if (d.flag) win(d.flag);
      else tell("尚未达成目标，调整后再试。");
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const disabled = busy || !!flag;
  return (
    <main className="room">
      <div className="room-nav">
        <a href="#/practice">
          <ArrowLeft size={16} /> 返回题库
        </a>
        <span>
          <Box size={16} /> 实例 #{id}　·　
          {new Date(expires * 1000).toLocaleTimeString()} 到期
        </span>
        <MyLabs />
        <ThemeToggle />
      </div>
      <div className="playground">
        <div className="room-board">
          <div className="room-kicker">
            CYBERRANGE　/　{room.kind.toUpperCase()}
          </div>
          <h1>{title}</h1>
          {p.material && <pre>{p.material}</pre>}
          {p.numbers && (
            <>
              <p>选一个数、一个运算符，再选另一个数。把四个数合并为 24。</p>
              <div className="pieces">
                {values.map((n, i) => (
                  <button
                    key={i}
                    disabled={disabled || values.length === 1}
                    className={first === i ? "picked" : ""}
                    onClick={() => choose(i)}
                  >
                    {fmt(n)}
                  </button>
                ))}
              </div>
              <div className="symbols">
                {Object.entries(glyph).map(([k, v]) => (
                  <button
                    key={k}
                    disabled={disabled || first < 0}
                    className={op === k ? "picked" : ""}
                    onClick={() => operation(k)}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </>
          )}
          {p.capacity && (
            <>
              <p>
                依次点击来源杯和目标杯。每次倒到来源空或目标满，量出恰好 1 升。
              </p>
              <div className="pieces jugs">
                {p.capacity.map((cap, i) => (
                  <button
                    key={i}
                    disabled={disabled}
                    onClick={() => choose(i)}
                    className={first === i ? "picked" : ""}
                  >
                    <small>
                      {"ABC"[i]} · {cap} L
                    </small>
                    <i style={{ height: (levels[i] * 100) / cap + "%" }} />
                    <b>{levels[i]} L</b>
                  </button>
                ))}
              </div>
            </>
          )}
          {p.grid && (
            <>
              <p>
                填满所有空格，每行、每列和每个 3 × 3 宫内的 1–9 各出现一次。
              </p>
              <div className="sudoku">
                {Array.from(p.grid, (given, i) => (
                  <input
                    key={i}
                    aria-label={
                      Math.floor(i / 9) + 1 + "行" + ((i % 9) + 1) + "列"
                    }
                    readOnly={given !== "0" || disabled}
                    value={digits[i] === "0" ? "" : digits[i] || ""}
                    inputMode="numeric"
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const v = e.target.value.slice(-1);
                      if (!v || /^[1-9]$/.test(v)) {
                        write(
                          digits.slice(0, i) + (v || "0") + digits.slice(i + 1),
                        );
                        tell("");
                      }
                    }}
                  />
                ))}
              </div>
            </>
          )}
          {!p.material && !flag && (
            <div className="symbols">
              {!p.grid && (
                <button
                  disabled={!steps.length || busy}
                  onClick={() => reset(steps.slice(0, -1))}
                >
                  <Undo2 size={15} />
                  撤销
                </button>
              )}
              <button
                disabled={busy}
                onClick={() => {
                  reset([]);
                  write(p.grid || "");
                }}
              >
                <RotateCcw size={15} />
                重置
              </button>
            </div>
          )}
        </div>
        <div className="room-side">
          <div className="eyebrow">实例验证</div>
          <h2>
            {flag
              ? "解谜成功"
              : p.grid
                ? "九宫进度"
                : p.material
                  ? "教学材料"
                  : "操作记录"}
          </h2>
          {p.grid ? (
            <p>已填 {digits.replaceAll("0", "").length} / 81</p>
          ) : (
            <ol>
              {history.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ol>
          )}
          {p.material ? (
            <p>请在原题目页提交答案。</p>
          ) : flag ? (
            <>
              <code>{flag}</code>
              <button
                className="green"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(flag);
                    tell("已复制，请回原题提交");
                  } catch {
                    tell("请选中上方 Flag 复制");
                  }
                }}
              >
                <Copy size={16} />
                复制 Flag
              </button>
            </>
          ) : (
            <>
              <p>
                验证成功后会显示本实例的 Flag。请在原题页提交，关闭环境后失效。
              </p>
              <button className="green" disabled={busy} onClick={check}>
                {busy ? "验证中…" : "验证并领取 Flag"}
              </button>
            </>
          )}
          <p role="status">{msg}</p>
        </div>
      </div>
    </main>
  );
}
