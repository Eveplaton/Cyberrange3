import { build } from "vite";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
// Keep the review build independent from the live Vite entry and API proxy.
const dir = resolve(process.argv[2] || "preview/dist");
const result = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    assetsInlineLimit: 2_000_000,
    rolldownOptions: { input: "preview/index.html" },
  },
});
const { output } = Array.isArray(result) ? result[0] : result;
const js = output.filter((o) => o.type === "chunk");
const css = output.filter((o) => o.fileName.endsWith(".css"));
if (js.length !== 1 || css.length !== 1 || output.length !== 3)
  throw Error("Unexpected external preview assets");
let html = await readFile("preview/index.html", "utf8");
html = html
  .replace(
    "</head>",
    () =>
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'\"><style>" +
      css[0].source +
      "</style></head>",
  )
  .replace(
    /<script.*?<\/script>/,
    () =>
      '<script type="module">' +
      js[0].code.replace(/<\/script/gi, "<\\/script") +
      "</script>",
  );
await mkdir(dir, { recursive: true });
await writeFile(resolve(dir, "Cyberrange-V4.html"), html);
