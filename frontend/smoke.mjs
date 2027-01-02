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
      LAB_LIMIT: "4",
      CR_COACH_MODEL: "",
      DEEPSEEK_API_KEY: "",
      CR_HTTPS: "0",
      CR_CAPTCHA: "0",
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
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--no-proxy-server", "--disable-crash-reporter"],
    headless: true,
  });
  const page = await browser.newPage();
  page.on("pageerror", console.error);
  page.setDefaultTimeout(8000);
  await page.goto("http://127.0.0.1:15173");
  if (process.env.PREVIEW) {
    await page.setViewportSize({ width: 1440, height: 930 });
    await page.locator(".hero").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: process.env.PREVIEW + "/Cyberrange.png",
      fullPage: true,
    });
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await phone.goto("http://127.0.0.1:15173");
    await phone.locator(".hero").waitFor();
    await phone.waitForTimeout(900);
    await phone.screenshot({
      path: process.env.PREVIEW + "/Mobile.png",
      fullPage: true,
    });
    await phone.close();
  }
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
  await click("管理工作台");
  await click("公共题库");
  await click("＋ 新建公共题目");
  await field("title", "事件日志");
  await field("category", "日志分析");
  await field("prompt", "统计事件数量");
  await field("answer", "2");
  await page.getByLabel("上传附件").setInputFiles({
    name: "events.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("one\ntwo"),
  });
  await page.getByText(/events.txt/).waitFor();
  await click("保存题目");
  await page.getByText("事件日志", { exact: true }).waitFor();
  if (process.env.PREVIEW)
    await page.screenshot({
      path: process.env.PREVIEW + "/Library.png",
      fullPage: true,
    });
  await click("赛事列表");
  await click("＋ 创建赛事");
  await field("minimum", "1");
  await field("title", "新生赛");
  await click("保存草稿");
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
  await click("赛事选题");
  await page.getByLabel("选择事件日志").check();
  await click("选入比赛 (1)");
  await page.getByText("已更新赛事题目").waitFor();
  await click("赛事管理");
  await page.getByText(/无阻断项/).waitFor();
  await click("预览赛题");
  await page.locator(".preview41 button").first().click();
  if (await page.locator('.shade input[name="value"]').count())
    throw Error("preview allows submission");
  await click("×");
  await click("收起预览");
  await click("发布并开放报名");
  await click("确认");
  await click("×");
  await click("管理工作台");
  if (process.env.PREVIEW) {
    await page.waitForTimeout(500);
    await page.screenshot({
      path: process.env.PREVIEW + "/Desk.png",
      fullPage: true,
    });
  }
  await click("AI 模型");
  await click("添加模型");
  const dialog = page.getByRole("dialog", { name: "添加模型" });
  await dialog.getByLabel("显示名称").fill("校内 Qwen");
  await dialog.getByLabel("模型 ID").fill("qwen2.5-coder:7b");
  if (process.env.V51_PREVIEW)
    await page.screenshot({ path: process.env.V51_PREVIEW + "/add-model.png" });
  await page.setViewportSize({ width: 360, height: 800 });
  if (await dialog.evaluate((node) => node.scrollWidth > node.clientWidth + 1))
    throw Error("model form overflow");
  await page.setViewportSize({ width: 1366, height: 768 });
  await click("保存模型");
  await page.getByText("校内 Qwen", { exact: true }).waitFor();
  if (await page.getByRole("button", { name: "设为默认" }).isEnabled())
    throw Error("untested model selected");
  await click("编辑");
  await page.getByRole("dialog").getByLabel("显示名称").fill("校内 Qwen 7B");
  await click("保存模型");
  await page.getByText("校内 Qwen 7B", { exact: true }).waitFor();
  if (process.env.V51_PREVIEW)
    await page.screenshot({ path: process.env.V51_PREVIEW + "/models.png" });
  page.once("dialog", (d) => d.accept());
  await click("删除 校内 Qwen 7B");
  await page.getByText("已删除模型", { exact: true }).waitFor();
  console.log("AI model add/edit/delete PASS");
  await click("资源概览");
  const policy = page.locator('select[name="reserve"]');
  if ((await policy.inputValue()) !== "2")
    throw Error("expected two reserved slots");
  await policy.selectOption("1");
  page.once("dialog", (d) => d.accept());
  await click("保存预留");
  await page.getByText(/已更新比赛预留/).waitFor();
  await page.waitForFunction(
    () =>
      document.querySelector('select[name="reserve"] option:default')?.value ===
      "1",
  );
  console.log("Reservation configuration while Worker offline PASS");
  const visitor = await browser.newContext();
  const denied = await visitor.request.post(
    "http://127.0.0.1:15173/api/access/add",
    { data: { name: "audit_demo" } },
  );
  if (denied.status() !== 403) throw Error("Expected access denial");
  await visitor.close();
  await click("审计日志");
  await page.getByLabel("请求结果").selectOption("denied");
  await page
    .locator(".audit-line")
    .filter({ hasText: "audit_demo" })
    .getByText("权限拒绝 · 403")
    .waitFor();
  await page.getByLabel("请求结果").selectOption("all");
  await page
    .locator(".audit-line")
    .filter({ hasText: "登录" })
    .first()
    .waitFor();
  if (process.env.AUDIT_PREVIEW)
    await page.screenshot({ path: process.env.AUDIT_PREVIEW, fullPage: true });
  await click("账号与权限");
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
  await click("退出登录");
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
  await click("×");
  const player = await browser.newPage();
  player.setDefaultTimeout(10000);
  const act = (name) =>
    player.getByRole("button", { name, exact: true }).click();
  await player.goto("http://127.0.0.1:15173");
  await act("登录 / 注册");
  await act("注册选手账号");
  for (const action of ["注册", "登录"]) {
    await player.locator("input[name=name]").fill("player01");
    await player.locator("input[name=password]").fill(password);
    await act(action);
    if (action === "注册") await player.getByText("注册成功，请登录").waitFor();
  }
  await player.getByRole("button", { name: "player01" }).waitFor();
  await player.locator(".card").filter({ hasText: "新生挑战" }).click();
  await player.locator(".sync41.active41").waitFor();
  await act("报名参赛");
  await player.locator("input[name=value]").fill("蓝队");
  await act("确认");
  await act("×");
  await player.getByText("队伍邀请码").waitFor();
  await player.reload();
  await player.getByText("队伍邀请码").waitFor();
  const phase = async (name) => {
    await click(name);
    await click("确认");
    await click("×");
  };
  await act("提交报名");
  await player.locator(".entry b").getByText("待审核").waitFor();
  await click("报名审核");
  await page.getByRole("button", { name: "通过", exact: true }).waitFor();
  await page.waitForTimeout(550);
  if (process.env.PREVIEW)
    await page.screenshot({
      path: process.env.PREVIEW + "/Registrations.png",
      fullPage: true,
    });
  await click("通过");
  await page.getByText("审核已保存").waitFor();
  await click("赛事管理");
  await page.locator(".sync41.active41").waitFor();
  await page.getByText(/无阻断项/).waitFor();
  if (process.env.V41_PREVIEW) {
    await page.waitForTimeout(400);
    await page.screenshot({
      path: process.env.V41_PREVIEW + "/checks.png",
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 360, height: 800 });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("mobile preflight overflow");
  await page.setViewportSize({ width: 1366, height: 768 });
  await phase("立即开赛");
  await player.locator(".card").filter({ hasText: "样本统计" }).waitFor();
  // Simulate a reverse proxy rejecting just the event stream. Keep REST online.
  await player.route("**/api/live?*", (route) =>
    route.fulfill({ status: 503, body: "Unavailable" }),
  );
  await player.reload();
  await player.getByText("定时刷新", { exact: true }).waitFor();
  await player.locator(".card").filter({ hasText: "样本统计" }).click();
  const draft = player.locator('input[placeholder="输入答案"]');
  await draft.fill("未提交草稿");
  await click("暂停比赛");
  await field("reason", "赛场设备维护");
  await click("确认暂停比赛");
  await player
    .locator(".alert41")
    .filter({ hasText: "比赛已暂停" })
    .first()
    .waitFor({ timeout: 12000 });
  if (!(await draft.isDisabled())) throw Error("input active during pause");
  await player.unroute("**/api/live?*");
  await player.locator(".sync41.active41").waitFor({ timeout: 15000 });
  await click("恢复比赛");
  await field("reason", "维护完成");
  await click("确认恢复比赛");
  await player.locator(".alert41").waitFor({ state: "hidden" });
  if (!(await draft.isEnabled()) || (await draft.inputValue()) !== "未提交草稿")
    throw Error("answer lost on pause");
  await act("×");
  console.log("SSE fallback, reconnect, pause and draft preservation PASS");
  await act("首页");
  await player.getByText("继续比赛", { exact: true }).click();
  await player.locator(".card").filter({ hasText: "样本统计" }).click();
  await phase("冻结公开榜");
  await player.getByText(/上方积分仅本人或本队可见/).waitFor();
  await player.locator("input[name=value]").fill("3");
  await act("提交答案");
  await player.getByText("回答正确 +250").waitFor();
  await act("×");
  await player
    .locator(".stats strong")
    .filter({ hasText: "250" })
    .first()
    .waitFor();
  if (process.env.V41_PREVIEW) {
    await player.locator(".theme-toggle").first().click();
    await player.waitForTimeout(600);
    await player.screenshot({
      path: process.env.V41_PREVIEW + "/freeze.png",
      fullPage: true,
    });
  }
  await act("赛事大屏");
  await player.locator(".msNotice").waitFor();
  if (await player.locator(".msPlot").count())
    throw Error("frozen score chart leaked");
  await player.getByText("暂无公开解题记录").waitFor();
  await phase("结束并结算");
  await player.getByText("首解 · 蓝队").waitFor();
  await act("只看首解");
  await player.getByLabel("查找队伍").fill("红队");
  await player.getByText("没有匹配的队伍").waitFor();
  await player.getByLabel("查找队伍").fill("");
  const slider = player.getByLabel("回放进度");
  await slider.press("Home");
  await player.getByText("暂无公开解题记录").waitFor();
  await player.getByLabel("回放速度").selectOption("time");
  await act("播放回放");
  await player.locator(".msPlot svg").waitFor();
  await player.getByText("首解 · 蓝队").waitFor();
  await act("全屏展示");
  await player.getByRole("button", { name: "退出全屏" }).waitFor();
  if (process.env.V41_PREVIEW)
    await player.screenshot({
      path: process.env.V41_PREVIEW + "/screen43.png",
    });
  await act("退出全屏");
  await player.waitForFunction(() => !document.fullscreenElement);
  await player.setViewportSize({ width: 360, height: 800 });
  await player.locator(".matchScreen").scrollIntoViewIfNeeded();
  await player.waitForTimeout(300);
  if (
    await player.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    )
  ) {
    throw Error("screen overflow");
  }
  await player.setViewportSize({ width: 1366, height: 768 });
  console.log(
    "Match screen: freeze, replay, search, fullscreen and mobile PASS",
  );
  await act("WriteUp");
  await act("打开报告");
  await player.locator(".writing").fill("## 统计方法\n逐条核对。");
  await act("提交评审");
  await player
    .locator(".reports b")
    .getByText("待评审", { exact: true })
    .waitFor();
  await click("WriteUp");
  await click("查看评审");
  await page.getByText(/逐条核对/).waitFor();
  await page.waitForTimeout(550);
  if (process.env.PREVIEW)
    await page.screenshot({
      path: process.env.PREVIEW + "/Review.png",
      fullPage: true,
    });
  await click("评审通过");
  await page.locator(".reports b").getByText("已通过").waitFor();
  await click("积分榜");
  await page.locator(".podium").getByText("250 pts").waitFor();
  await page.locator("article").getByText("250 pts").waitFor();
  await page.locator(".chart").waitFor();
  if (process.env.PREVIEW) {
    await page.waitForTimeout(600);
    await page.screenshot({
      path: process.env.PREVIEW + "/Board.png",
      fullPage: true,
    });
  }
  const file = page.waitForEvent("download");
  await click("导出最终成绩 CSV");
  await file;
  await click("赛事管理");
  await phase("开放赛后复现");
  await click("alice");
  await click("退出登录");
  await click("确认");
  await click("登录 / 注册");
  await credentials("admin");
  await click("登录");
  await click("管理工作台");
  await click("资源概览");
  await page
    .getByRole("heading", { name: "最近调度事件", exact: true })
    .waitFor();
  await click("公共题库");
  for (const [title, category, kind] of [
    ["记录归类", "日志分析", ""],
    ["日志分析实验室", "日志分析", "logs"],
    ["安全配置检查", "安全配置", "config"],
    ["事件时间线还原", "应急响应", "timeline"],
  ]) {
    await click("＋ 新建公共题目");
    await field("title", title);
    await field("category", category);
    await field(
      "prompt",
      kind
        ? "启动环境后阅读模拟数据，按提示完成本次练习。"
        : "本次模拟审计记录共 10 条，其中 3 条失败。成功的有几条？",
    );
    if (kind) await page.locator('select[name="kind"]').selectOption(kind);
    else await field("answer", "7");
    await click("保存题目");
    const row = page.locator(".library article").filter({ hasText: title });
    page.once("dialog", (d) => d.accept());
    await row.getByText("发布练习", { exact: true }).click();
    await row.getByText("下架", { exact: true }).waitFor();
  }
  await act("题库");
  await player.locator(".problemTitle").filter({ hasText: "记录归类" }).click();
  await act("打开 Wagner 助手");
  await player
    .locator(".wgSide")
    .getByText(/服务器尚未启用/)
    .waitFor();
  await act("播放问候");
  await player.locator('.wgOrb[data-phase="talk"]').waitFor();
  await player.waitForFunction(
    () => document.querySelector(".wgMascot canvas").width > 60,
  );
  await act("停止朗读");
  await act("梳理思路");
  await player
    .locator(".wgSide")
    .getByText(/离线提示 · 把已知/)
    .waitFor();
  await act("关闭助教");

  await player.route("**/api/wagner/history", (route) =>
    route.fulfill({ json: { enabled: true, left: 20, chats: [] } }),
  );
  await player.route("**/api/wagner/chat", (route) =>
    route.fulfill({
      contentType: "application/x-ndjson",
      body: [
        { left: 19 },
        { delta: "**学习建议**\n\n" },
        { delta: "先区分状态和数量，再用 $a+b$ 检查你的分类。" },
        { done: "f".repeat(32) },
      ]
        .map((x) => JSON.stringify(x) + "\n")
        .join(""),
    }),
  );
  await act("打开 Wagner 助手");
  await player.locator(".wgSide textarea").waitFor();
  const shot = async (name) => {
    await player.waitForTimeout(230);
    if (
      await player.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      )
    )
      throw Error("Wagner overflow " + name);
    if (process.env.V51_PREVIEW)
      await player.screenshot({
        path: process.env.V51_PREVIEW + "/" + name + ".png",
      });
  };
  await player.setViewportSize({ width: 1366, height: 768 });
  const practiceURL = await player
    .locator(".wgSide .wgHead a")
    .evaluate((a) => a.href);
  await shot("Wagner-side");
  await player.locator(".wgSide textarea").fill("保留草稿");
  await act("收起 Wagner 助手");
  await player.mouse.move(500, 250);
  await player.locator(".wgMascot canvas").waitFor();
  await shot("Wagner-orb");
  if (process.env.WAGNER_IDLE_TEST) {
    await player
      .locator('.wgMascot [data-phase="sleep"]')
      .waitFor({ timeout: 52000 });
    await player.mouse.move(350, 300);
    await player.locator('.wgMascot [data-phase="idle"]').waitFor();
    console.log("Idle and wake PASS");
  }
  const star = player.locator(".wgMascot");
  const point = await star.boundingBox();
  await player.mouse.move(point.x + 25, point.y + 25);
  await player.mouse.down();
  await player.mouse.move(72, 660, { steps: 10 });
  await player.mouse.up();
  if (
    (await star.boundingBox()).x > 100 ||
    (await player.locator(".wgSide").isVisible())
  )
    throw Error("star drag");
  await act("打开 Wagner 助手");
  if ((await player.locator(".wgSide textarea").inputValue()) !== "保留草稿")
    throw Error("draft lost");
  await player.setViewportSize({ width: 360, height: 800 });
  await act("收起 Wagner 助手");
  await player.mouse.move(190, 140);
  await shot("Wagner-orb-mobile");
  const rect = await player.getByLabel("练习答案").boundingBox();
  const mascot = await star.boundingBox();
  if (mascot.y + mascot.height > rect.y && mascot.y < rect.y + rect.height)
    throw Error("Wagner overlaps input");
  await act("打开 Wagner 助手");
  await player.setViewportSize({ width: 1366, height: 768 });
  await act("展开工作区");
  await player.locator(".wgPage textarea").waitFor();
  await shot("Wagner");
  await player.evaluate(
    () => (document.documentElement.dataset.theme = "dark"),
  );
  await shot("Wagner-dark");
  await player.evaluate(
    () => (document.documentElement.dataset.theme = "light"),
  );
  await player.route(
    "**/api/wagner/chat",
    async (route) => {
      await new Promise((res) => setTimeout(res, 500));
      await route.fulfill({ status: 503 }).catch(() => {});
    },
    { times: 1 },
  );
  await act("学习计划");
  await player.locator(".wgPage input").check();
  await act("发送问题");
  await act("停止生成");
  await player.getByText("已停止生成").waitFor();
  await player.locator(".wgPage input").uncheck();
  await act("概念讲解");
  if (await player.getByRole("button", { name: "发送问题" }).isEnabled())
    throw Error("Consent");
  await player.locator(".wgPage input").check();
  await act("发送问题");
  await player.locator(".wgMsg math").first().waitFor({ state: "attached" });
  await player.setViewportSize({ width: 360, height: 800 });
  await shot("Wagner-mobile");
  await act("历史对话");
  await player.locator(".wgHistory").waitFor();
  await player.setViewportSize({ width: 1280, height: 720 });
  await player.unroute("**/api/wagner/history");
  await player.unroute("**/api/wagner/chat");
  await player.goto(practiceURL);
  console.log("Wagner offline, consent, mock stream and mobile PASS");
  await act("1 · 读懂题意");
  await act("本地 AI 讲解");
  await player.getByText(/未配置本地模型/).waitFor();
  await act("2 · 梳理思路");
  await player.getByText(/把已知条件/).waitFor();
  if (process.env.V41_PREVIEW)
    await player.screenshot({
      path: process.env.V41_PREVIEW + "/coach50.png",
      fullPage: true,
    });
  await act("收藏");
  await player.getByLabel("练习答案").fill("7");
  await act("提交答案");
  await player.getByText(/回答正确，已记录/).waitFor();
  async function checkPanel(name) {
    await page.waitForTimeout(300);
    if (process.env.V41_PREVIEW)
      await page.screenshot({
        path: process.env.V41_PREVIEW + "/" + name + ".png",
        fullPage: true,
      });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForTimeout(200);
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      )
    )
      throw Error(name + " overflow");
    await page.setViewportSize({ width: 1366, height: 768 });
  }
  await click("教学分析");
  await click("近 7 天");
  await page
    .locator(".insTable tr")
    .filter({ hasText: "记录归类" })
    .getByText("100%")
    .waitFor();
  await checkPanel("teaching43");
  await click("仅看有未通过者");
  await page.getByText("当前条件下暂无题目").waitFor();
  await page.getByLabel("分析范围").selectOption({ index: 1 });
  await page
    .locator(".insTable tr")
    .filter({ hasText: "样本统计" })
    .getByText("100%")
    .waitFor();
  await click("资源监控");
  await page.getByText(/该时段暂无采样/).waitFor();
  // Telemetry fixture only in this browser. The smoke server has no Docker host.
  await page.route("**/api/admin/resources", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    d.online = true;
    d.nodes = [
      { name: "local", online: 1, drain: 0, capacity: 4, occupied: 0 },
      { name: "east", online: 1, drain: 0, capacity: 2, occupied: 0 },
    ];
    d.at = d.now;
    d.stats = { cpu: 27, memory: 88, disk: 45 };
    d.history = Array.from({ length: 60 }, (_, i) => ({
      minute: Math.floor(d.now / 60) - 59 + i,
      cpu: 20 + Math.round(Math.sin(i) * 10),
      memory: i === 59 ? 88 : 40 + Math.floor(i * 0.64 + Math.sin(i) * 4),
      disk: 45,
      active: (i + 1) % 5,
    })).filter((_, i) => i !== 32);
    await route.fulfill({ response, json: d });
  });
  await page.locator(".rail34 button").click();
  await page.getByText(/内存使用率达到 88%/).waitFor();
  await page.getByRole("button", { name: "暂停接单" }).waitFor();
  await checkPanel("monitor43");
  await click("6 小时");
  await page.locator(".insMetrics button").filter({ hasText: "CPU" }).click();
  await page.getByRole("img", { name: "CPU趋势" }).waitFor();
  await page.unroute("**/api/admin/resources");
  console.log("V4.3 teaching, contest aggregates and telemetry PASS");
  await act("← 返回题库");
  await player.getByText("4 题", { exact: false }).first().waitFor();
  if (process.env.TRAIN_PREVIEW)
    await player.screenshot({
      path: process.env.TRAIN_PREVIEW,
      fullPage: true,
    });
  await act("player01");
  await act("个人中心");
  await player.getByText("近 112 天活跃 1 天，累计提交 1 次").waitFor();
  if ((await player.locator(".growCalendar button").count()) !== 112)
    throw Error("heatmap");
  await player.getByRole("img", { name: "各方向完成率雷达图" }).waitFor();
  await player.setViewportSize({ width: 1366, height: 820 });
  const captureGrowth = async (name) => {
    await player.waitForTimeout(350);
    const widths = await player
      .locator(".growCalendar button")
      .evaluateAll((cells) =>
        cells.map((c) => c.getBoundingClientRect().width),
      );
    if (Math.max(...widths) - Math.min(...widths) > 1)
      throw Error("heatmap cell sizes");
    if (process.env.V41_PREVIEW)
      await player.screenshot({
        path: process.env.V41_PREVIEW + "/growth-" + name + ".png",
        fullPage: true,
      });
    if (
      await player.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      )
    )
      throw Error("growth overflow " + name);
  };
  if (
    (await player.locator(".suggest50 a").count()) !== 3 ||
    (await player
      .locator(".suggest50 a")
      .filter({ hasText: "记录归类" })
      .count())
  )
    throw Error("recommendations");
  console.log("V5 coach, fallback and recommendations PASS");
  await captureGrowth("desktop");
  await player.locator(".theme-toggle").first().click();
  await player.setViewportSize({ width: 360, height: 800 });
  await captureGrowth("mobile");
  await player.setViewportSize({ width: 1366, height: 768 });
  await player.getByLabel("路线方向").selectOption("日志分析");
  await act("只看收藏");
  await player.getByText("本路线已完成").waitFor();
  await player.reload();
  await player.getByText("路线进度 1 / 2").waitFor();
  await player.locator(".growNext a").click();
  console.log(
    "Personal growth, calendar, radar, route filters and deep link PASS",
  );
  await player.getByText(/环境服务暂不可用/).waitFor();
  // Temporary DB only. This driver exercises UI transitions without enabling a fallback in production.
  const driver = spawn(
    "python",
    [
      "-c",
      "from backend.test_training import Simulator; from backend.worker import tick; import time; engine=Simulator()\\nwhile True: tick(engine); time.sleep(.25)".replaceAll(
        "\\n",
        "\n",
      ),
    ],
    {
      cwd: "..",
      env: {
        ...process.env,
        DB: join(folder, "test.db"),
        ADMIN_PASSWORD: password,
      },
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  try {
    await act("启动环境 · 30 分钟");
    const material = player.locator(".lab pre");
    await material.waitFor();
    await act("续期 15 分钟");
    await player
      .locator(".lab")
      .getByText(/已续期 1/)
      .waitFor();
    await player.locator(".lab").getByText("我的环境").click();
    await player.locator("dialog[open] .mineCard").first().waitFor();
    await player.keyboard.press("Escape");
    await player.evaluate(() => window.scrollTo(0, 0));
    await player.waitForTimeout(350);
    if (process.env.TRAIN_PREVIEW)
      await player.screenshot({
        path: process.env.TRAIN_PREVIEW.replace("Practice.png", "Lesson.png"),
        fullPage: true,
      });
    const answer = (await material.innerText())
      .split("\n")
      .filter((s) => s.endsWith("ERROR")).length;
    await player.getByLabel("练习答案").fill(String(answer));
    await act("提交答案");
    await player.getByText(/回答正确，已记录/).waitFor();
    await player.locator(".lab").getByText("已关闭").waitFor();
  } finally {
    if (driver.exitCode === null) {
      const exit = new Promise((r) => driver.once("exit", r));
      driver.kill();
      await exit;
    }
  }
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
