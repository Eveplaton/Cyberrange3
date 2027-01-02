import { useEffect, useRef, useState } from "react";
import { voiceLevel, useVoice } from "./voice";

export type Phase =
  "idle" | "pulse" | "think" | "drag" | "sleep" | "cheer" | "talk";
export function reactTo(phase: Phase) {
  window.dispatchEvent(new CustomEvent("wagner-orb", { detail: phase }));
}
const tau = Math.PI * 2;
const { cos, sin } = Math;
const colors = {
  idle: ["#5affd9", "#50dbff", "#737dff", "#dc96ff"],
  think: ["#cdadff", "#9096ff", "#586eff", "#69f4fd"],
  cheer: ["#ffdb80", "#91ffb6", "#2dffe1", "#6babff"],
  talk: ["#53ffba", "#52f9ff", "#7798ff", "#f3a5ff"],
};
function painter(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!;
  let size = 0,
    detail = false;
  function resize() {
    const width = canvas.clientWidth;
    detail = width > 180;
    size = Math.max(
      1,
      Math.min(
        1250,
        Math.round(width * Math.max(devicePixelRatio, detail ? 1.35 : 2)),
      ),
    );
    canvas.width = canvas.height = size;
  }
  function glow(
    x: number,
    y: number,
    r: number,
    color: string,
    strength: number,
  ) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color + "00");
    c.fillStyle = g;
    c.globalAlpha = strength;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function draw(
    t: number,
    phase: Phase,
    tiltX: number,
    tiltY: number,
    level: number,
    pulse: number,
  ) {
    const active = phase === "think";
    const palette =
      phase === "talk"
        ? colors.talk
        : active
          ? colors.think
          : phase === "cheer"
            ? colors.cheer
            : colors.idle;
    const radius =
      size * (0.384 + 0.009 * sin(t * 1.7) + level * 0.036 + pulse * 0.026);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, size, size);
    c.save();
    c.setTransform(radius, 0, 0, radius, size / 2, size / 2);
    c.globalCompositeOperation = "source-over";
    glow(0, 0.04, 1.3, palette[2], 0.36 + pulse * 0.36);
    c.rotate(-0.48 + sin(t * 0.42) * 0.18 + tiltY * 0.17);
    const glass = c.createRadialGradient(-0.33, -0.48, 0.03, 0, 0, 1);
    for (const [offset, col] of [
      [0, "#225076"],
      [0.44, "#142443"],
      [0.8, "#101633"],
      [0.96, "#192858"],
      [1, "#567fcc"],
    ] as const)
      glass.addColorStop(offset, col);
    c.fillStyle = glass;
    c.globalAlpha = 0.98;
    c.beginPath();
    c.arc(0, 0, 1, 0, tau);
    c.fill();
    c.save();
    c.clip();
    c.globalCompositeOperation = "lighter";
    glow(-0.52, -0.55, 0.91, palette[0], 0.48);
    glow(0.51, 0.46, 0.97, palette[3], 0.41);
    glow(-0.2, 0.1, 0.78, palette[2], 0.18 + level * 0.22);
    const silk = c.createLinearGradient(-0.4, -0.91, 0.45, 0.92);
    palette.forEach((color, i) => silk.addColorStop(i / 3, color));
    // Rotate spherical parallels in two planes. Vary their spacing to create woven ribbons.
    const count = detail ? 105 : 32,
      samples = detail ? 152 : 72;
    const tilt = 0.44 * sin(t * 0.65) + tiltY * 0.37;
    const ct = cos(tilt),
      st = sin(tilt);
    const speed = t * 0.44 + tiltX * 0.46;
    const waves = Array.from({ length: samples + 1 }, (_, j) => {
      const a = (tau * j) / samples;
      return [cos(a), sin(a), sin(2 * a + speed), cos(3 * a - speed * 0.7)];
    });
    for (let side = -1; side <= 1; side += 2) {
      if (side === 1) {
        glow(0, 0, 0.7, "#05081d", 0.25);
        glow(-0.17, -0.06, 0.51, palette[1], 0.12);
      }
      for (let i = 1; i < count; i++) {
        const u = i / count;
        const latitude =
          (u - 0.5) * Math.PI + 0.105 * sin(6 * Math.PI * u + sin(t * 0.6));
        const band = 0.5 + 0.5 * cos(u * 6 * Math.PI + t * 0.65);
        let drawing = false;
        c.beginPath();
        for (const [ca, sa, w, b] of waves) {
          const a =
            latitude +
            cos(latitude) *
              ((0.39 + level * 0.14) * w +
                0.13 * b +
                0.1 * sa * sin(t + u * 6));
          const x = cos(a) * ca,
            y = sin(a),
            z = cos(a) * sa;
          const depth = z * ct + y * st;
          if (depth * side < -0.012) {
            drawing = false;
            continue;
          }
          const py = y * ct - z * st;
          if (!drawing) c.moveTo(x, py);
          else c.lineTo(x, py);
          drawing = true;
        }
        c.strokeStyle = silk;
        c.globalAlpha =
          (side < 0 ? 0.095 : 0.42) *
          (detail ? 1 : 1.42) *
          (0.58 + 0.42 * band);
        c.lineWidth = (detail ? 0.0037 : 0.016) * (1 + 0.65 * band);
        c.stroke();
      }
    }
    // Polished rim and travelling flecks of light.
    const rim = c.createLinearGradient(0, -1, 0, 1);
    rim.addColorStop(0, "#eeffff");
    rim.addColorStop(0.46, "#a1caff25");
    rim.addColorStop(1, "#ffceff");
    c.strokeStyle = rim;
    c.globalAlpha = 0.8;
    c.lineWidth = detail ? 0.012 : 0.034;
    c.beginPath();
    c.arc(0, 0, 0.994, 0, tau);
    c.stroke();
    c.globalAlpha = 0.45;
    c.lineWidth = detail ? 0.007 : 0.018;
    c.beginPath();
    c.arc(0.05, 0.04, 0.98, 3.62, 4.68);
    c.stroke();
    for (let k = 0; k < (detail ? 94 : 14); k++) {
      const a = k * 2.4 + t * 0.11,
        r = Math.sqrt((k * 0.618) % 1);
      c.globalAlpha = 0.42 + 0.38 * sin(t * 2 + k);
      c.fillStyle = "#eeffff";
      c.beginPath();
      c.arc(r * cos(a), r * sin(a), detail ? 0.004 : 0.013, 0, tau);
      c.fill();
    }
    c.restore();
    for (let j = 0; j < 2; j++) {
      c.save();
      c.rotate((j ? -0.33 : 0.38) + 0.14 * sin(t * 0.55 + j));
      const ry = j ? 0.49 : 0.29,
        rx = j ? 1.125 : 1.19;
      c.lineWidth = detail ? 0.003 : 0.014;
      c.strokeStyle = palette[j ? 2 : 1];
      c.globalAlpha = 0.55;
      c.beginPath();
      // Intersect the projected orbit with the unit sphere's silhouette.
      const cutoff = Math.sqrt((rx * rx - 1) / (rx * rx - ry * ry));
      const arc = Math.asin(cutoff);
      c.ellipse(0, 0, rx, ry, 0, -arc, Math.PI + arc);
      c.stroke();
      const a = t * (j ? -0.83 : 1.02) + j * 2;
      if (sin(a) > -cutoff) {
        const x = rx * cos(a),
          y = ry * sin(a);
        glow(x, y, 0.098, palette[j ? 3 : 0], 0.75);
        c.globalAlpha = 1;
        c.fillStyle = "#f5ffff";
        c.beginPath();
        c.arc(x, y, detail ? 0.014 : 0.032, 0, tau);
        c.fill();
      }
      c.restore();
    }
    c.restore();
  }
  return { resize, draw };
}

export default function Orb({ phase = "idle" }: { phase?: Phase }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [burst, setBurst] = useState<Phase>();
  const voice = useVoice();
  const state = voice.text ? "talk" : (burst ?? phase);
  const current = useRef(state);
  useEffect(() => {
    current.current = state;
  }, [state]);
  useEffect(() => {
    const el = ref.current!,
      paint = painter(el);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      last = 0,
      t = 0.9,
      timeout = 0,
      x = 0,
      y = 0,
      dx = 0,
      dy = 0,
      power = 0,
      pulseStart = -1000,
      visible = true;
    function cue(e: Event) {
      const next = (e as CustomEvent<Phase>).detail;
      pulseStart = performance.now();
      setBurst(next);
      clearTimeout(timeout);
      timeout = window.setTimeout(
        () => setBurst(undefined),
        next === "pulse" ? 720 : 1800,
      );
    }
    function pointer(e: PointerEvent) {
      if (reduce.matches) return;
      dx = (e.clientX / innerWidth) * 2 - 1;
      dy = (e.clientY / innerHeight) * 2 - 1;
    }
    function loop(now: number) {
      const mode = current.current;
      if (now - last >= (reduce.matches ? 250 : mode === "sleep" ? 140 : 32)) {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        power += ((mode === "talk" ? voiceLevel(now) : 0) - power) * 0.42;
        x += (dx - x) * 0.13;
        y += (dy - y) * 0.13;
        if (!reduce.matches)
          t +=
            dt *
            (mode === "think"
              ? 2.9
              : mode === "sleep"
                ? 0.15
                : mode === "drag"
                  ? 1.8
                  : 1);
        paint.draw(
          t,
          mode,
          reduce.matches ? 0 : x,
          reduce.matches ? 0 : y,
          reduce.matches ? 0 : power,
          reduce.matches
            ? 0
            : sin(Math.PI * Math.min(1, Math.max(0, now - pulseStart) / 720)),
        );
      }
      if (visible) frame = requestAnimationFrame(loop);
    }
    const ro = new ResizeObserver(() => {
      paint.resize();
      last = -500;
    });
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible) frame = requestAnimationFrame(loop);
    });
    paint.resize();
    paint.draw(t, current.current, 0, 0, 0, 0);
    ro.observe(el);
    io.observe(el);
    window.addEventListener("pointermove", pointer, { passive: true });
    window.addEventListener("wagner-orb", cue);
    return () => {
      visible = false;
      ro.disconnect();
      io.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      window.removeEventListener("pointermove", pointer);
      window.removeEventListener("wagner-orb", cue);
    };
  }, []);
  return (
    <canvas
      className="wgOrb"
      ref={ref}
      data-phase={state}
      aria-hidden="true"
      style={{
        display: "block",
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
    />
  );
}
