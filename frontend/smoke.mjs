import { chromium } from "playwright-core";
import { createServer } from "vite";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const folder = mkdtempSync(join(tmpdir(), "cyberrange-"));
const password = randomUUID();
const proc = spawn(
  "python",
  ["-m", "uvicorn", "backend.app:app", "--port", "18188"],
  {
    cwd: "..",
    env: {
      ...process.env,
      DB: join(folder, "test.db"),
      ADMIN_PASSWORD: password,
    },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
let browser, server;
try {
  await new Promise((resolve, reject) => {
    proc.on("exit", () => reject(Error("Test server unavailable")));
    proc.stdout.on("data", () => {});
    let n = 0;
    const timer = setInterval(async () => {
      try {
        if (++n > 40 || proc.exitCode !== null) {
          clearInterval(timer);
          reject(Error("timeout"));
          return;
        }
        if ((await fetch("http://127.0.0.1:18188/api/events")).ok) {
          clearInterval(timer);
          resolve();
        }
      } catch {}
    }, 250);
  });
  server = await createServer({
    configFile: false,
    server: {
      host: "127.0.0.1",
      port: 15173,
      strictPort: true,
      proxy: { "/api/": "http://127.0.0.1:18188" },
    },
  });
  await server.listen();
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const page = await browser.newPage();
  page.on("pageerror", console.error);
  page.setDefaultTimeout(8000);
  await page.goto("http://127.0.0.1:15173");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const field = (name, value) =>
    page.locator('[name="' + name + '"]').fill(value);
  const credentials = async (name) => {
    await field("name", name);
    await field("password", password);
  };
  await click("登录 / 注册");
  await credentials("admin");
  await click("登录");
  await click("＋ 创建赛事");
  await field("title", "新生赛");
  await click("确认");
  await click("＋ 新建题目");
  await field("title", "样本统计");
  await field("category", "数据分析");
  await field("prompt", "记录共有多少条？");
  await field("answer", "3");
  await click("确认");
  await page.getByText("题目已保存").waitFor();
  await click("×");
  await click("赛事管理");
  await click("编辑");
  await field("points", "250");
  await click("确认");
  await page.getByText("题目已保存").waitFor();
  await click("×");
  await page.getByText("250 pts").waitFor();
  await click("权限后台");
  await click("＋ 新建账号");
  await credentials("alice");
  await click("确认");
  await page.getByText("alice", { exact: true }).waitFor();
  await click("＋ 新建角色");
  await field("name", "新生裁判");
  await page.getByLabel("管理赛事 · 新生赛").check();
  await click("确认");
  await click("分配角色");
  await page.getByLabel("新生裁判").check();
  await click("确认");
  await click("admin");
  await click("确认");
  await click("登录 / 注册");
  await credentials("alice");
  await click("登录");
  await page.getByRole("button", { name: "alice" }).waitFor();
  await page.locator(".card").filter({ hasText: "新生赛" }).click();
  await click("赛事管理");
  await click("编辑赛事");
  await field("title", "新生挑战");
  await click("确认");
  await page.getByText("赛事已更新").waitFor();
  console.log("Browser PASS");
} finally {
  await browser?.close();
  await server?.close();
  if (proc.exitCode === null) {
    const done = new Promise((r) => proc.once("exit", r));
    proc.kill();
    await done;
  }
  rmSync(join(folder, "test.db"), { force: true });
}
