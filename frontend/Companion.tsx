import Orb, { reactTo } from "./Orb";
import { stopVoice } from "./voice";
import {
  createContext,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import "./design/companion.css";
const Wagner = lazy(() => import("./Wagner"));
export type Lesson = { item: number; version: number };
export const PracticeScope = createContext<(lesson?: Lesson) => void>(() => {});
const saved = "cyberrange.wagner.position";
function position(practice: boolean) {
  try {
    const p = JSON.parse(localStorage.getItem(saved) || "null");
    if (Number.isFinite(p?.x) && Number.isFinite(p?.y))
      return { x: p.x < 0.5 ? 0 : 1, y: limit(p.y, 1) };
  } catch {}
  return { x: practice && innerWidth >= 1024 ? 0 : 1, y: 1 };
}
function viewport() {
  const v = window.visualViewport;
  return {
    width: v?.width ?? innerWidth,
    height: v?.height ?? innerHeight,
    top: v?.offsetTop ?? 0,
    left: v?.offsetLeft ?? 0,
  };
}
function limit(n: number, max: number) {
  return Math.max(0, Math.min(max, n));
}
export function Companion({
  lesson,
  hidden,
}: {
  lesson?: Lesson;
  hidden: boolean;
}) {
  const [pos, move] = useState(() => position(!!lesson)),
    [screen, measure] = useState(viewport);
  const [mode, set] = useState<"closed" | "mini" | "open">("closed");
  const button = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const drag = useRef<
    | { x: number; y: number; startX: number; startY: number; moved: boolean }
    | undefined
  >(undefined);
  const [dragging, setDragging] = useState(false);
  const [resting, rest] = useState(false);
  useEffect(() => {
    let timer = 0,
      last = 0;
    const wake = () => {
      last = Date.now();
      if (timer) return;
      rest(false);
      timer = window.setTimeout(check, 45000);
    };
    const check = () => {
      const delay = 45000 - (Date.now() - last);
      if (delay > 0) timer = window.setTimeout(check, delay);
      else {
        timer = 0;
        rest(true);
      }
    };
    const events = ["pointermove", "pointerdown", "keydown", "scroll"];
    events.forEach((name) =>
      window.addEventListener(name, wake, { passive: true }),
    );
    wake();
    return () => {
      clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, wake));
      stopVoice();
    };
  }, []);
  const mobile = screen.width < 851;
  const size = mobile ? 46 : 60;

  const edge = 0;
  const bottom = mobile ? (lesson ? 150 : 96) : 24;
  const spanX = Math.max(1, screen.width - size - edge * 2);
  const spanY = Math.max(1, screen.height - size - bottom - 72);
  const x = edge + limit(pos.x, 1) * spanX,
    y = 72 + limit(pos.y, 1) * spanY;
  const leftRoom = x - 20,
    rightRoom = screen.width - x - size - 20;
  const width = Math.min(374, screen.width - 20);
  const beside = !mobile && Math.max(leftRoom, rightRoom) >= width;
  const usable = screen.height - (mobile ? 72 : 0);
  const height = Math.min(
    532,
    beside ? screen.height - 24 : Math.max(y - 22, usable - y - size - 22),
  );
  const px = beside
    ? leftRoom >= rightRoom
      ? x - width - 10
      : x + size + 10
    : 10 + limit(x + size / 2 - width / 2, screen.width - width - 20);
  const py = beside
    ? 12 + limit(y + size - height - 12, screen.height - height - 24)
    : y > usable - y - size
      ? y - height - 10
      : y + size + 10;
  const compact = height < 405;
  const open = mode === "open";
  function save(point: typeof pos) {
    const p = { x: point.x < 0.5 ? 0 : 1, y: limit(point.y, 1) };
    move(p);
    try {
      localStorage.setItem(saved, JSON.stringify(p));
    } catch {}
  }
  useEffect(() => {
    function sync() {
      measure(viewport());
    }
    window.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      const el = e.target as Node;
      if (!panel.current?.contains(el) && !button.current?.contains(el))
        set("mini");
    }
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);
  return (
    <div className="wgCompanion" hidden={hidden}>
      <button
        className="wgMascot"
        data-edge={pos.x < 0.5 ? "left" : "right"}
        data-dragging={dragging}
        type="button"
        ref={button}
        aria-expanded={open}
        aria-label={open ? "收起 Wagner 助手" : "打开 Wagner 助手"}
        style={{
          left: x + screen.left,
          top: y + screen.top,
          width: size,
          height: size,
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          drag.current = {
            startX: e.clientX,
            startY: e.clientY,
            x,
            y,
            moved: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const dx = e.clientX - d.startX,
            dy = e.clientY - d.startY;
          if (!d.moved && Math.hypot(dx, dy) < 5) return;
          setDragging(true);
          d.moved = true;
          move({
            x: limit((d.x + dx - edge) / spanX, 1),
            y: limit((d.y + dy - 72) / spanY, 1),
          });
        }}
        onPointerCancel={() => {
          setDragging(false);
          if (drag.current?.moved) save(pos);
          drag.current = undefined;
        }}
        onPointerUp={() => {
          setDragging(false);
          if (drag.current?.moved) save(pos);
        }}
        onClick={(e) => {
          if (!e.detail || !drag.current?.moved) {
            reactTo("pulse");
            set(open ? "mini" : "open");
          }
        }}
        onKeyDown={(e) => {
          if (
            !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
          )
            return;
          e.preventDefault();
          save({
            x: e.key === "ArrowLeft" ? 0 : e.key === "ArrowRight" ? 1 : pos.x,
            y: limit(
              pos.y +
                (e.key === "ArrowUp" ? -24 : e.key === "ArrowDown" ? 24 : 0) /
                  spanY,
              1,
            ),
          });
        }}
      >
        <Orb phase={dragging ? "drag" : resting && !open ? "sleep" : "idle"} />
      </button>
      {mode !== "closed" && (
        <div
          className="wgBubble"
          ref={panel}
          hidden={!open}
          style={{
            width,
            height: compact ? Math.min(520, usable - 20) : height,
            left: px + screen.left,
            top: (compact ? Math.max(10, usable - 530) : py) + screen.top,
          }}
        >
          <Suspense fallback={<p>正在唤醒 Wagner…</p>}>
            <Wagner
              {...lesson}
              close={() => {
                set("closed");
                button.current?.focus({ preventScroll: true });
              }}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
}
