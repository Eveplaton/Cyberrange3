// Capture the local V3 build with fixture data. Never connect to the live service.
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
    mode: c.mode === "团队赛" ? "team" : "solo",
    description: "",
    team: c.joined ? "Mint Lab" : null,
    tools: true,
    start: Date.parse(c.date) / 1000,
    finish: Date.parse(c.date) / 1000 + 10800,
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
              rights: Array.from({ length: 14 }, (_, i) => !guest && i === 2),
              users: [],
              assigned: [],
              roles: [],
              labels: {},
            }
          : path === "/api/environments"
            ? { now, online: true, rows: [{ id: 1 }, { id: 2 }] }
            : path === "/api/practice"
              ? tasks.map((q) => ({
                  ...q,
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
  for (const [name, path] of [
    ["home", ""],
    ["lobby", "events"],
    ["practice", "practice"],
    ["arena", "events/1"],
    ["admin", "users"],
    ["guest", ""],
  ]) {
    guest = name === "guest";
    await p.goto("about:blank");
    await p.goto("http://localhost/#/" + path);
    await p.locator("nav").waitFor();
    if (name === "admin")
      await p.getByText("赛事列表", { exact: true }).first().click();
    await p.waitForTimeout(360);
    await shot(name + "3");
    await p.locator("main").waitFor();
  }
} finally {
  await b.close();
}
