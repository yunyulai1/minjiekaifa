// 临时诊断:demo 库聊天室消息数与页面高度(跑完即删)
import { chromium } from "playwright-core";
import { DatabaseSync } from "node:sqlite";

const BASE = "http://localhost:3001";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const db = new DatabaseSync("data/demo.db");
const rows = db
  .prepare("SELECT content, created_at, withdrawn_at FROM team_messages ORDER BY created_at DESC LIMIT 12")
  .all();
console.log("--- demo 库最近 12 条消息 ---");
for (const r of rows) {
  console.log(
    `${r.created_at} ${r.withdrawn_at ? "[已撤回]" : ""} ${String(r.content).slice(0, 40).replace(/\n/g, "|")}`
  );
}
db.close();

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
await page.goto(BASE + "/login");
await page.locator('input[type="email"]').fill("demo-member@demo.local");
await page.locator('input[type="password"]').fill("demo123456");
await Promise.all([
  page.waitForURL("**/dashboard"),
  page.locator('button[type="submit"]').click(),
]);
const teamId = await page.evaluate(() => {
  const hrefs = [...document.querySelectorAll('a[href^="/teams/"]')]
    .map((a) => a.getAttribute("href"))
    .filter((h) => /^\/teams\/[a-f0-9-]+$/.test(h ?? ""));
  return hrefs[0].split("/").pop();
});
await page.goto(BASE + `/teams/${teamId}/discussion`);
await page.waitForTimeout(2000);
const stats = await page.evaluate(() => ({
  bodyH: document.body.scrollHeight,
  innerH: window.innerHeight,
  msgCount: document.querySelectorAll("div.flex.gap-3").length,
  msgRows: document.querySelectorAll('p.whitespace-pre-wrap').length,
  longRows: [...document.querySelectorAll("p.whitespace-pre-wrap")].filter((p) =>
    p.textContent.includes("接口联调")
  ).length,
}));
console.log("--- 成员聊天室页面状态 ---");
console.log(JSON.stringify(stats));
await page.evaluate(() => window.scrollTo(0, 999999));
await page.waitForTimeout(800);
console.log("滚动后 scrollY =", await page.evaluate(() => Math.round(window.scrollY)));
await browser.close();
