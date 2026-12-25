import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export function mount(canvas: HTMLCanvasElement, still = false) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: still,
  });
  renderer.setSize(
    still
      ? 1152
      : Math.min(1050, Math.round(canvas.clientWidth * devicePixelRatio)),
    still
      ? 1152
      : Math.min(1050, Math.round(canvas.clientWidth * devicePixelRatio)),
    false,
  );
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  const scene = new T.Scene(),
    rig = new T.Group(),
    view = new T.OrthographicCamera(-3.8, 3.8, 3.8, -3.8, 0.1, 80);
  view.position.set(7, 6, 9);
  view.lookAt(0, 0, 0);
  const gen = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment(),
    env = gen.fromScene(room, 0.02);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.83;
  gen.dispose();
  room.dispose();
  const light = new T.DirectionalLight(0xffffff, 1.6);
  light.position.set(3, 8, -4);
  scene.add(light, rig);
  function outline(p: T.Path, s: number, r: number) {
    p.moveTo(-s + r, -s);
    p.lineTo(s - r, -s);
    p.quadraticCurveTo(s, -s, s, -s + r);
    p.lineTo(s, s - r);
    p.quadraticCurveTo(s, s, s - r, s);
    p.lineTo(-s + r, s);
    p.quadraticCurveTo(-s, s, -s, s - r);
    p.lineTo(-s, -s + r);
    p.quadraticCurveTo(-s, -s, -s + r, -s);
  }
  function plate(
    size: number,
    hole: number,
    height: number,
    y: number,
    color: string,
    glass: number,
    bevel = 0.075,
  ) {
    const shape = new T.Shape();
    outline(shape, size, 0.29);
    if (hole) {
      const p = new T.Path();
      outline(p, hole, 0.16);
      shape.holes.push(p);
    }
    const geo = new T.ExtrudeGeometry(shape, {
      depth: height,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 5,
      curveSegments: 12,
    });
    geo.center();
    geo.rotateX(-Math.PI / 2);
    const mat = new T.MeshPhysicalMaterial({
      color,
      roughness: 0.095,
      metalness: glass ? 0.1 : 0.58,
      clearcoat: 1,
      transmission: glass,
      ior: 1.48,
      thickness: height + 0.36,
      attenuationColor: new T.Color("#00dd99"),
      attenuationDistance: 1.15,
      transparent: glass > 0,
      opacity: glass > 0.5 ? 0.56 : 1,
      side: T.DoubleSide,
    });
    const obj = new T.Mesh(geo, mat);
    obj.position.y = y;
    rig.add(obj);
    if (glass > 0.5) {
      const edges = new T.LineSegments(
        new T.EdgesGeometry(geo, 16),
        new T.LineBasicMaterial({
          color: 0xf0ffff,
          opacity: 0.55,
          transparent: true,
        }),
      );
      obj.add(edges);
    }
    return obj;
  }
  for (const [i, y] of [-1.34, -0.24, 0.86].entries()) {
    plate(
      1.97,
      0.96,
      0.38,
      y,
      i === 1 ? "#00aa70" : "#a2ffec",
      i === 1 ? 0.1 : 0.74,
    );
    plate(
      1.98,
      1.9,
      0.035,
      y - 0.223,
      i === 1 ? "#004d41" : "#078b70",
      0,
      0.025,
    );
    plate(1.92, 1.88, 0.012, y + 0.27, "#eaffff", 0, 0.008);
  }
  const gem = new T.Mesh(
    new T.OctahedronGeometry(1.04, 1),
    new T.MeshPhysicalMaterial({
      color: "#00cf8b",
      clearcoat: 1,
      metalness: 0.89,
      roughness: 0.06,
      flatShading: true,
    }),
  );
  gem.position.y = 1.37;
  gem.scale.y = 1.16;
  gem.rotation.y = 0.35;
  rig.add(gem);
  const dots: T.Mesh[] = [];
  for (const [x, y, z, s] of [
    [-2.42, 1.2, 1.47, 0.31],
    [2.53, 0.83, -1.33, 0.24],
    [2.33, -1.58, -1.92, 0.13],
    [-1.55, 2.1, -1.2, 0.13],
    [-2.18, -0.96, 2.03, 0.14],
  ]) {
    const m = new T.Mesh(
      new T.BoxGeometry(s, s, s),
      new T.MeshPhysicalMaterial({
        color: "#11dca3",
        roughness: 0.13,
        metalness: 0.5,
        clearcoat: 1,
      }),
    );
    m.position.set(x, y, z);
    m.rotation.set(0.23, 0.46, 0.22);
    rig.add(m);
    dots.push(m);
  }
  let x = 0,
    y = 0,
    frame = 0,
    last = -100,
    visible = true;
  const move = (e: PointerEvent) => {
    x = e.clientX / innerWidth - 0.5;
    y = e.clientY / innerHeight - 0.5;
  };
  const watch = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
  function draw(ms: number) {
    if (!still) frame = requestAnimationFrame(draw);
    if (!visible || ms - last < 40) return;
    last = ms;
    const t = ms * 0.001;
    rig.rotation.y = -0.02 + 0.09 * Math.sin(t * 0.6) + x * 0.28;
    rig.rotation.x = y * 0.17;
    rig.position.y = 0.07 * Math.sin(t);
    gem.rotation.y = 0.4 + t * 0.24;
    gem.position.y = 1.57 + 0.11 * Math.sin(t * 1.4);
    dots.forEach((m, i) => (m.rotation.x = t * 0.25 + i));
    renderer.render(scene, view);
  }
  draw(0);
  if (!still) {
    watch.observe(canvas);
    window.addEventListener("pointermove", move);
  }
  return () => {
    cancelAnimationFrame(frame);
    watch.disconnect();
    window.removeEventListener("pointermove", move);
    rig.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.LineSegments) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    env.dispose();
    renderer.dispose();
  };
}
