import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const dir = resolve(process.argv[2] || "preview/dist");
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-proxy-server", "--disable-crash-reporter"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 125));
  });
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  p.setDefaultTimeout(4000);
  const el = (s) => p.locator(s).first();
  const click = async (s) => el(s).click();
  const press = async (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  async function visit(route, selector) {
    await p.evaluate((path) => (location.hash = "#/" + path), route);
    await el(selector).waitFor({ state: "attached" });
    await p.evaluate(() => document.fonts.ready.then(() => true));
  }
  const shot = async (name) =>
    p.screenshot({ path: resolve(dir, name + "4.png") });
  await p.goto(pathToFileURL(resolve(dir, "Cyberrange-V4.html")).href);
  const scenes = [
    ["", ".feature", "home"],
    ["practice", ".qrow", "practice"],
    ["events/1", ".tasks", "arena"],
    ["users", ".arow", "admin"],
    ["events", ".cards", "lobby"],
    ["practice/1001", ".split", "task"],
    ["events/1/task/1006", "dialog", "drawer"],
  ];
  for (const dark of [false, true]) {
    if (dark) await click('header [title="切换深色模式"]');
    for (const [path, anchor, name] of scenes) {
      await visit(path, anchor);
      for (const [width, height] of [
        [1366, 768],
        [1920, 1080],
        [1536, 864],
        [1440, 900],
        [1280, 720],
        [1024, 768],
        [768, 900],
        [390, 844],
        [360, 800],
      ]) {
        await p.setViewportSize({ width, height });
        const stats = await p.evaluate(() => {
          const count = (q) =>
            [...document.querySelectorAll(q)].filter(
              (x) => x.getBoundingClientRect().bottom <= innerHeight,
            ).length;
          const nav = document.querySelector("nav");
          return {
            overflow: document.documentElement.scrollWidth - innerWidth,
            nav: nav ? nav.scrollWidth - nav.clientWidth : 0,
            rows: count(".qrow:not(.head)"),
            admin: count(".arow:not(.head)"),
            navH: nav?.offsetHeight,
          };
        });
        if (
          stats.overflow ||
          stats.nav > 1 ||
          (width >= 768 && stats.navH && stats.navH !== 63)
        )
          errors.push([width, name, stats]);
        if (name === "practice" && [1366, 360].includes(width)) {
          const palette = await p.evaluate(() => {
            const colors = new Map();
            for (const el of document.querySelectorAll(
              ".qrow .category,.qrow .level",
            )) {
              const { color, backgroundColor } = getComputedStyle(el);
              const lum = (s) =>
                s
                  .match(/\d+/g)
                  .map(Number)
                  .reduce(
                    (a, n, i) =>
                      a +
                      [0.2126, 0.7152, 0.0722][i] *
                        (n <= 10
                          ? n / 3294.6
                          : ((n / 255 + 0.055) / 1.055) ** 2.4),
                    0.05,
                  );
              const a = lum(color),
                b = lum(backgroundColor);
              if (
                Math.max(a, b) / Math.min(a, b) < 4.5 ||
                el.scrollWidth > el.clientWidth
              )
                throw Error(el.textContent + " contrast or width");
              colors.set(el.textContent, backgroundColor);
            }
            return [...colors.values()];
          });
          assert.equal(new Set(palette).size, 8);
        }
        if (width === 1366) {
          if (name === "practice" || name === "admin") {
            console.log(name, stats.rows || stats.admin);
            assert.ok(stats.rows >= 7 || stats.admin >= 9);
          }
          await shot((dark ? "dark-" : "") + name);
        }
        if (width === 390) await shot((dark ? "night-" : "phone-") + name);
      }
    }
    await p.keyboard.press("Escape");
    await p.setViewportSize({ width: 1366, height: 768 });
    await click(".profile");
    await press("访客首页");
    await el(".hero").waitFor();
    assert.ok(
      await el(".crystal img").evaluate(
        (e) => e.complete && e.naturalWidth > 0,
      ),
    );
    await p.mouse.move(0, 0);
    await shot(dark ? "dark-guest" : "guest");
    for (const width of [1920, 1536, 1440, 1280, 1024, 768, 390, 360]) {
      await p.setViewportSize({ width, height: 844 });
      assert.ok(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            Array.from(document.querySelectorAll(".orbitNode")).every((btn) => {
              const r = btn.getBoundingClientRect();
              return btn.contains(
                document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ),
              );
            }),
        ),
      );
      if (width === 390) await shot(dark ? "night-guest" : "phone-guest");
    }
    for (const category of ["Web", "Crypto", "Reverse"]) {
      await press("浏览 " + category + " 题目");
      await el(".qrow:not(.head)").waitFor();
      assert.equal(await el(".tabs [aria-pressed=true]").innerText(), category);
      await press("全部");
      await visit("", ".hero");
    }
    await p.setViewportSize({ width: 1366, height: 768 });
    await visit("events", ".lobby");
    const covers = await p
      .locator(".cover svg")
      .evaluateAll((nodes) => nodes.map((node) => node.innerHTML));
    assert.equal(new Set(covers).size, covers.length);
    await press("报名中");
    assert.equal(
      await p.locator(".eventCard").count(),
      Number(await p.locator(".tabs [aria-pressed=true] span").innerText()),
    );

    await click(".profile");
    await press("Alice · 管理工作台");
    await el(".arow").waitFor();
  }
  await click('.work [title="切换浅色模式"]');
  await press("切换侧栏");
  assert.equal(await el("aside").evaluate((e) => e.offsetWidth), 64);
  await press("切换侧栏");
  await press("创建赛事");
  await el("[name=name]").fill("测试赛");
  await press("保存草稿");
  await el(".arow b").waitFor();
  assert.equal(await el(".arow b").innerText(), "测试赛");
  await press("更多操作 测试赛");
  await press("移入回收站");
  await press("确认移入");
  await press("回收站");
  await press("恢复");
  await press("赛事列表");
  await visit("practice", ".qrow");
  await el(".find input").fill("失落");
  assert.equal(await p.locator(".qrow:not(.head)").count(), 1);
  await press("收藏失落的响应头");
  await click(".qrow a");
  await el(".split").waitFor();
  await click("main a");
  await el(".find").waitFor();
  assert.equal(await el(".find input").inputValue(), "失落");
  await visit("events/1", ".tasks");
  await click(".task:not(.solved)");
  await el("dialog input").fill("flag{JAN}");
  await press("提交答案");
  await el("dialog [role=status] p").waitFor();
  assert.equal(await el("dialog [role=status]").innerText(), "#1　回答正确");
  await p.keyboard.press("Escape");
  await press("积分榜");
  await el(".rank.solved").waitFor();
  assert.match(await el(".rank.solved").innerText(), /900/);
  await visit("", ".feature");
  await click(".topLabs");
  await press("续期 15 分钟");
  await press("关闭环境");
  await press("确认关闭");
  await p.keyboard.press("Escape");
  assert.equal(await p.locator(".envRow").count(), 1);
  await click(".profile");
  await press("Alice · 选手首页");
  assert.equal(await p.locator(".adminLink").count(), 0);
  await p.setViewportSize({ width: 360, height: 800 });
  await press("我的");
  await press("Alice · 管理工作台");
  await press("切换侧栏");
  await el("dialog").getByText("回收站").click();
  await el("main h1").waitFor();
  assert.equal(await el("main h1").innerText(), "回收站");
  const pairs = [
    ["text", "surface"],
    ["muted", "surface"],
    ["muted", "sub"],
    ["muted", "bg"],
    ["accent", "bg"],
    ["ink", "tint"],
    ["warn", "warm"],
    ["danger", "red"],
    ["blue", "bluebg"],
    ["purple", "violet"],
    ["on", "accent"],
    ["outline", "surface"],
    ["outline", "bg"],
    ["accent", "sub"],
  ];
  for (const theme of ["light", "dark"]) {
    const result = await p.evaluate(
      ({ theme, pairs }) => {
        document.documentElement.dataset.theme = theme;
        const css = getComputedStyle(document.documentElement);
        const L = (k) =>
          css
            .getPropertyValue("--" + k)
            .trim()
            .slice(1)
            .replace(/^(.)(.)(.)$/, "$1$1$2$2$3$3")
            .match(/../g)
            .map((x) => parseInt(x, 16) / 255)
            .reduce(
              (s, n, i) =>
                s +
                [0.2126, 0.7152, 0.0722][i] *
                  (n < 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4),
              0.05,
            );
        return pairs.map(([a, b]) => Math.max(L(a) / L(b), L(b) / L(a)));
      },
      { theme, pairs },
    );
    result.forEach((n, i) =>
      assert.ok(
        n >= (pairs[i][0] === "outline" ? 3 : 4.5),
        theme + " " + pairs[i].join("/"),
      ),
    );
  }
  assert.deepEqual(errors, []);
  console.log("Preview offline interactions OK");
} finally {
  await browser.close();
}
