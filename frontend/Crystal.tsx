import { useEffect, useRef, useState } from "react";
export function Crystal() {
  const ref = useRef<HTMLCanvasElement>(null),
    [ready, set] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (
      !node ||
      matchMedia("(prefers-reduced-motion: reduce), (max-width: 760px)").matches
    )
      return;
    const lost = () => set(false);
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
      .catch(() => set(false));
    return () => {
      node.removeEventListener("webglcontextlost", lost);
      disposed = true;
      stop?.();
    };
  }, []);
  return (
    <div className="crystal" aria-hidden="true">
      <div className="orbit" />
      <div className="orbit second" />
      <div className="glass">
        {!ready && <img src="/crystal.png" alt="" />}
        <canvas ref={ref} />
      </div>
      <i className="cross a">+</i>
      <i className="cross b">+</i>
    </div>
  );
}
