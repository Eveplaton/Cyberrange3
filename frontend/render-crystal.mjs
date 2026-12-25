import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
const server = await createServer({
  configFile: false,
  server: { host: "127.0.0.1", port: 15671, strictPort: true },
});
await server.listen();
const b = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  const page = await b.newPage();
  await page.goto("http://127.0.0.1:15671/glassScene.ts", {
    waitUntil: "commit",
  });
  const data = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    const { mount } = await import("/glassScene.ts");
    const stop = mount(canvas, true);
    const url = canvas.toDataURL();
    stop();
    return url.split(",")[1];
  });
  mkdirSync("public", { recursive: true });
  writeFileSync("public/crystal.png", Buffer.from(data, "base64"));
} finally {
  await b.close();
  await server.close();
}
