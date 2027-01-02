import { build } from "vite";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const result = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    lib: {
      entry: "preview/WagnerStage.tsx",
      name: "WagnerStage",
      formats: ["iife"],
    },
    cssCodeSplit: false,
  },
});
const { output } = Array.isArray(result) ? result[0] : result;
const asset = (path, type) =>
  "data:" +
  type +
  ";base64," +
  readFileSync("public/" + path).toString("base64");
const js = output
  .find((x) => x.type === "chunk")
  .code.replaceAll("/wagner-hello.wav", asset("wagner-hello.wav", "audio/wav"));
const css = output.find((x) => x.fileName.endsWith(".css")).source;
mkdirSync("preview/dist", { recursive: true });
writeFileSync(
  "preview/dist/Wagner.html",
  `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wagner · 动态几何球</title><style>
${css}
</style><body><div id="root"></div><script>window.process={env:{NODE_ENV:'production'}};${js}</script></body></html>`,
);
