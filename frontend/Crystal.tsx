import { useEffect, useRef, useState } from "react";
export function Crystal() {
  const ref = useRef<HTMLCanvasElement>(null),
    [live, toggle] = useState(false),
    [ready, set] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (
      !live ||
      !node ||
      matchMedia("(prefers-reduced-motion: reduce), (max-width: 760px)").matches
    )
      return;
    const lost = () => {
      set(false);
      toggle(false);
    };
    node.addEventListener("webglcontextlost", lost);
    let disposed = false,
      stop: (() => void) | undefined;
    import("./glassScene")
      .then(({ mount }) => {
        if (!disposed) {
          stop = mount(node);
          set(true);
        }
      })
      .catch(lost);
    return () => {
      node.removeEventListener("webglcontextlost", lost);
      disposed = true;
      stop?.();
    };
  }, [live]);
  return (
    <div className="crystal">
      <div className="orbit" />
      <div className="orbit second" />
      <div className={ready ? "glass" : "glass drift"} aria-hidden="true">
        {!ready && <img src="/crystal.png" alt="" />}
        {live && <canvas ref={ref} />}
      </div>
      <button
        className="render-mode"
        aria-pressed={live}
        onClick={() => {
          set(false);
          toggle(!live);
        }}
      >
        {live ? "关闭 3D" : "开启 3D"}
      </button>
      <i aria-hidden="true" className="cross a">
        +
      </i>
      <i aria-hidden="true" className="cross b">
        +
      </i>
    </div>
  );
}
