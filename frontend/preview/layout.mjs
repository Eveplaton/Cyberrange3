// Exercise the production V4 build with local fixtures. Never connect to the live service.
import { chromium } from "playwright-core";
import { resolve } from "node:path";
const dir = resolve(process.argv[2] || "preview/dist") + "/";
const b = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-proxy-server", "--disable-crash-reporter"],
});
try {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  p.setDefaultTimeout(5000);
  const shot = async (name) => {
    await p.waitForTimeout(230);
    await p.screenshot({ path: dir + name + ".png" });
  };
  const { tasks, events } = await import("./data.ts");
  const now = Math.floor(Date.now() / 1000);
  const matches = events.map((c) => ({
    ...c,
    title: c.name,
    now,
    registrationStatus: c.joined ? "已通过" : null,
    mode: c.mode === "团队赛" ? "team" : "solo",
    description: "",
    team: c.joined ? "Mint Lab" : null,
    tools: true,
    start: Date.parse(c.date) / 1000,
    finish: now + 9256,
    judge: c.id !== 1,
  }));
  const game = {
    ...matches[0],
    labs: Object.fromEntries(
      tasks.filter((q) => q.docker).map((q) => [q.id, "room"]),
    ),
    rule: { mode: "team", minimum: 1, maximum: 4, capacity: 50, manual: 1 },
    entries: [
      {
        name: "Mint Lab",
        captain: "Alice",
        people: ["Alice"],
        status: "已通过",
        note: "",
      },
    ],
    me: "Mint Lab",
    approved: true,
    teammates: ["Alice"],
    notices: [],
    ranks: [
      ["NorthStar", 1850],
      ["ByteFlow", 1360],
      ["Echo", 1180],
      ["Mint Lab", 700],
      ["Null", 420],
      ["Daybreak", 280],
    ],
    done: [1001, 1007, 1003, 1009, 1002],
    tasks: tasks.map((q) => [q.cat, q.name, q.points, "", "", q.id]),
    roster: [],
    invites: [],
    history: [],
    now,
    start: now - 1600,
    finish: now + 9256,
  };
  let guest = false;
  await p.route("**/*", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (!path.startsWith("/api/"))
      return r.fulfill({
        path: "dist" + (path === "/" ? "/index.html" : path),
      });
    return r.fulfill({
      json:
        path === "/api/access"
          ? {
              user: guest ? null : "Alice",
              rights: Array.from({ length: 14 }, (_, i) => !guest),
              users: [],
              assigned: [],
              roles: [],
              labels: {},
            }
          : path === "/api/environments"
            ? {
                now,
                online: true,
                rows: [
                  {
                    id: 1,
                    event: 1,
                    task: 1011,
                    eventName: matches[0].title,
                    mode: "match",
                    team: "Mint Lab",
                    title: tasks[10].name,
                    status: "running",
                    expires: now + 1300,
                    renewals: 0,
                  },
                  {
                    id: 2,
                    event: 0,
                    task: 1001,
                    title: tasks[0].name,
                    mode: "practice",
                    status: "queued",
                    position: 1,
                    renewals: 0,
                  },
                ],
              }
            : path === "/api/practice"
              ? tasks.map((q) => ({
                  ...q,
                  last: [1001, 1002, 1004].includes(q.id) ? now - 720 : null,
                  title: q.name,
                  kind: q.docker ? "room" : "",
                  category: q.cat,
                  difficulty: q.level,
                  passed: [1003, 1006, 1008, 1012, 1014].includes(q.id)
                    ? 1
                    : [1001, 1002, 1004].includes(q.id)
                      ? 0
                      : null,
                  saved: [1002, 1006].includes(q.id),
                  tags: "",
                }))
              : path === "/api/events"
                ? matches
                : path === "/api/events/1"
                  ? game
                  : [],
    });
  });
  const issues = [];
  p.on("pageerror", (e) => issues.push(e.message));
  for (const [name, path, ready] of [
    ["home", "", ".feature"],
    ["guest", "", ".hero"],
    ["practice", "practice", ".problemTitle"],
    ["arena", "events/1", ".task"],
    ["admin", "users", ".arow b"],
    ["lobby", "events", ".eventCard"],
    ["tools", "tools", ".tb33"],
  ]) {
    guest = name === "guest";
    await p.goto("about:blank");
    await p.goto("http://localhost/#/" + path);
    await p.locator(ready).first().waitFor();
    await p.evaluate(() => document.fonts.ready.then(() => true));
    for (const mode of ["light", "dark"]) {
      if (mode === "dark") await p.locator(".theme-toggle").first().click();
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
        if (width === 1366 || width === 390) {
          const sky = await p.evaluate(() => ["::before", "::after"].every(layer => {
            const style = getComputedStyle(document.body, layer);
            return style.pointerEvents === "none" && style.backgroundImage.includes("gradient");
          }));
          if (!sky) issues.push(["background", name, mode, width]);
        }
        const { excess, rows, nav, overlap } = await p.evaluate(() => {
          const visible = [
            ...document.querySelectorAll(".qrow:not(.head),.arow:not(.head)"),
          ].filter((n) => n.getBoundingClientRect().bottom <= innerHeight);
          const n = document.querySelector("nav");
          const box = (e) => e.getBoundingClientRect();
          const links = document.querySelector(".links");
          return {
            excess: document.documentElement.scrollWidth - innerWidth,
            rows: visible.length,
            nav: n ? n.scrollWidth - n.clientWidth : 0,
            overlap:
              links && innerWidth >= 768
                ? box(links).right > box(links.nextElementSibling).left
                : false,
          };
        });
        if (excess > 0 || nav > 1 || overlap)
          issues.push([name, width, excess, nav, overlap]);
        if (width === 1366 && ["practice", "admin"].includes(name)) {
          console.log(name, mode, rows);
          if (rows < (name === "practice" ? 7 : 9)) issues.push("row count");
        }
        if (name === "guest" || name === "home") {
          const ok = await p.evaluate(
            () =>
              Array.from(document.querySelectorAll(".orbitNode")).length ===
                3 &&
              Array.from(document.querySelectorAll(".orbitNode")).every((n) => {
                const box = n.getBoundingClientRect();
                return n.contains(
                  document.elementFromPoint(
                    box.x + box.width / 2,
                    box.y + box.height / 2,
                  ),
                );
              }),
          );
          if (!ok) issues.push(["orbit", name, mode, width]);
        }
        if ((name==='home'||name==='admin') && [1366,390].includes(width)){
const trigger=p.locator('.profile')
await trigger.click()
const menu=p.locator('#accountMenu')
await menu.waitFor()
const box=await menu.boundingBox(),a=await trigger.boundingBox()
if(!box||box.y<a.y+a.height||Math.abs(box.x+box.width-a.x-a.width)>5||await p.locator('dialog[open],.shade').count())issues.push(['menu',name,width])
await shot('menu-'+name+'-'+width+'-'+mode)
await p.keyboard.press('Escape')
await menu.waitFor({state:'hidden'})
await trigger.click()
await p.locator('main h1').first().click()
await menu.waitFor({state:'hidden'})
if(width===390&&name==='home'){
 await p.locator('.bottom button').last().click()
 await menu.waitFor()
 if((await menu.boundingBox()).y<200)issues.push('bottom menu')
 await p.keyboard.press('Escape')
}
}
if (width === 1366 || width === 390)
          await shot("live-" + name + "-" + width + "-" + mode);
      }
    }
    await p.locator(".theme-toggle").first().click();
  }
  for (const width of [1366, 360]) {
    await p.setViewportSize({ width, height: 800 });
    for (let i = 0; i < 3; i++) {
      await p.goto("http://localhost/#/");
      const button = p.locator(".featureLinks .orbitNode").nth(i);
      const category = (await button.innerText()).trim();
      await button.click();
      await p.locator(".qrow .category").first().waitFor();
      const rows = await p.locator(".qrow .category").allTextContents();
      if (!category || rows.some(value => value.trim() !== category))
        issues.push(["category", width, category, rows]);
    }
  }
  if (issues.length) throw Error(JSON.stringify(issues));
  console.log("Layout PASS");
} finally {
  await b.close();
}
