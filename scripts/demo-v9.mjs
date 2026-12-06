// V9 界面焕新演示：打开真实 Edge 窗口，把新界面直接摆给用户看
// 组长窗口开三个页签（工作台 hero / 任务看板 / 聊天室），组员窗口开聊天室，
// 结尾保持打开，由用户自己逛（侧边栏可切到通知中心/文件库/我的任务）。
// 运行：node scripts/demo-v9.mjs
import { chromium } from "playwright-core";

const BASE = "http://localhost:3001";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const browser = await chromium.launch({ executablePath: EDGE, headless: false });

async function login(ctx, email) {
  const page = await ctx.newPage();
  await page.goto(BASE + "/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("demo123456");
  await Promise.all([
    page.waitForURL("**/dashboard"),
    page.locator('button[type="submit"]').click(),
  ]);
  return page;
}

// ---------- 组长窗口 ----------
const leaderCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const leaderPage = await login(leaderCtx, "demo-leader@demo.local");
console.log("1. 组长已登录 → 工作台（渐变 hero 横幅 + 图标化 KPI + 项目卡）✓");

const teamId = await leaderPage.evaluate(() => {
  const hrefs = [...document.querySelectorAll('a[href^="/teams/"]')]
    .map((a) => a.getAttribute("href"))
    .filter((h) => /^\/teams\/[a-f0-9-]+$/.test(h ?? ""));
  return hrefs[0].split("/").pop();
});
const projectId = await leaderPage.evaluate(() => {
  const hrefs = [...document.querySelectorAll('a[href^="/projects/"]')]
    .map((a) => a.getAttribute("href"))
    .filter((h) => /^\/projects\/[a-f0-9-]+$/.test(h ?? ""));
  return hrefs[0] ? hrefs[0].split("/").pop() : null;
});

// 页签 2：任务看板（状态色条 / 彩色头像 / 星级徽章 / 列头圆点）
// 注意：项目链接藏在侧边栏折叠的 <details> 团队树里，先全部展开再点
if (projectId) {
  await leaderPage.evaluate(() =>
    document.querySelectorAll("details").forEach((d) => (d.open = true)),
  );
  await leaderPage.locator('a[href^="/projects/"]').first().click();
  await leaderPage.waitForURL(`**/projects/${projectId}`);
  console.log("2. 页签 2 = 任务看板（卡片状态色条 + 彩色负责人头像 + 星级徽章）✓");
}
// 页签 3：聊天室（彩色头像 + 自己的消息靠右渐变气泡 + 胶囊时间线）
const chatTab = await leaderCtx.newPage();
await chatTab.goto(BASE + `/teams/${teamId}/discussion`);
console.log("3. 页签 3 = 聊天室（彩色头像 / 自己的消息靠右 / 胶囊时间线）✓");

// ---------- 组员窗口 ----------
const memberCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const memberPage = await login(memberCtx, "demo-member@demo.local");
await memberPage.goto(BASE + `/teams/${teamId}/discussion`);
console.log("4. 组员已登录 → 聊天室（新界面 + SSE 实时推送，可发消息体验）✓");

console.log("演示就绪：三个窗口保持打开——");
console.log("  · 组长窗口页签 1 工作台：渐变 hero、KPI 卡片、进度条生长动画");
console.log("  · 组长窗口页签 2 看板：任务卡左侧状态色条、彩色头像");
console.log("  · 组长窗口页签 3 + 组员窗口：聊天室，自己的消息靠右渐变蓝气泡，头像按名字取色");
console.log("  · 可点侧边栏逛通知中心/文件库/我的任务/团队页，登录页深蓝渐变可退出后查看");
await new Promise(() => {});
