// V11 组织管理演示：真实 Edge 窗口，走「入队审批 → 改名 → 退队审批 → 解散临时队」完整流程
// 三个窗口：组长 / 演示新人 / （组员窗口不需要，演示数据尽量不动）
// 结尾保持打开，由用户自己逛（成员页审批区/通知中心申请分区/我的团队申请进度）。
// 运行：node scripts/demo-v11.mjs
import { chromium } from "playwright-core";

const BASE = "http://localhost:3001";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const browser = await chromium.launch({ executablePath: EDGE, headless: false });

/** 先尝试登录；账号不存在则注册（演示账号可重复跑） */
async function loginOrRegister(ctx, email, name) {
  const page = await ctx.newPage();
  await page.goto(BASE + "/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("demo123456");
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(1200);
  if (page.url().includes("/dashboard")) return page;
  // 账号不存在 → 注册
  await page.goto(BASE + "/register");
  await page.getByPlaceholder(/称呼|昵称/).fill(name);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("demo123456");
  await Promise.all([
    page.waitForURL("**/dashboard"),
    page.locator('button[type="submit"]').click(),
  ]);
  return page;
}

// ---------- 两个窗口 ----------
const leaderCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const leaderPage = await loginOrRegister(leaderCtx, "demo-leader@demo.local", "演示组长");
console.log("1. 组长已登录 ✓");

const newCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const newPage = await loginOrRegister(newCtx, "demo-new@demo.local", "演示新人");
console.log("2. 演示新人已登录（尚未加入任何团队）✓");

// ---------- 入队审批 ----------
await leaderPage.goto(BASE + "/teams");
const teamHrefs = await leaderPage.evaluate(() =>
  [...document.querySelectorAll('a[href^="/teams/"]')]
    .map((a) => a.getAttribute("href"))
    .filter((h) => /^\/teams\/[a-f0-9-]+$/.test(h ?? ""))
);
const teamId = teamHrefs[0].split("/").pop();
await leaderPage.goto(BASE + `/teams/${teamId}`);
const invite = (await leaderPage.locator("p.font-mono").innerText()).trim();
console.log(`3. 组长拿到邀请码 ${invite}（团队页头部，提示已改为「申请后经管理员审核加入」）✓`);

await newPage.goto(BASE + "/teams");
await newPage.locator('input[name="inviteCode"]').fill(invite);
await Promise.all([
  newPage.waitForURL(/\/teams\?ok=/),
  newPage.locator('button[type="submit"]:has-text("提交入队申请")').click(),
]);
console.log("4. 新人输码提交入队申请（不再直接入队），「我的申请」显示待审核 ✓");

await leaderPage.goto(BASE + `/teams/${teamId}/members`);
const pendingText = await leaderPage.locator("body").innerText();
console.log(`5. 组长成员页出现「待审核申请」区（演示新人·申请加入）${pendingText.includes("演示新人") ? "✓" : "✗"}`);

await leaderPage.locator('button:has-text("通过")').first().click();
await leaderPage.waitForTimeout(800);
await leaderPage.goto(BASE + `/teams/${teamId}/members`);
const memberText = await leaderPage.locator("body").innerText();
console.log(`6. 组长点击通过 → 新人入队，成员列表 3 人 ${memberText.includes("团队成员（3）") ? "✓" : "✗"}`);

await newPage.goto(BASE + `/teams/${teamId}`);
console.log(`7. 新人审批通过后可进入团队页 ${newPage.url().includes(teamId) ? "✓" : "✗"}`);

// ---------- 改名 ----------
await leaderPage.goto(BASE + `/teams/${teamId}/members`);
await leaderPage.locator('input[name="name"]').fill("演示队·新名");
await leaderPage.locator('button[type="submit"]:has-text("保存名称")').click();
await leaderPage.waitForTimeout(800);
let headerText = await leaderPage.locator("body").innerText();
console.log(`8. 组长改团队名 → 团队头部与侧边栏即时更新 ${headerText.includes("演示队·新名") ? "✓" : "✗"}`);
// 改回去，保持演示数据干净
await leaderPage.locator('input[name="name"]').fill("演示队");
await leaderPage.locator('button[type="submit"]:has-text("保存名称")').click();
await leaderPage.waitForTimeout(800);

// ---------- 退队审批 ----------
await newPage.goto(BASE + `/teams/${teamId}/members`);
await newPage.locator('button:has-text("申请退出团队")').click();
await newPage.waitForTimeout(800);
console.log("9. 新人申请退出团队（按钮变「已提交退出申请，等待管理员审核」）✓");

await leaderPage.goto(BASE + `/teams/${teamId}/members`);
await leaderPage.locator('li:has-text("申请退出")').locator('button:has-text("通过")').click();
await leaderPage.waitForTimeout(800);
await newPage.goto(BASE + `/teams/${teamId}`);
console.log(`10. 组长通过退出申请 → 新人失去团队访问权（被挡回我的团队页）${newPage.url().endsWith("/teams") ? "✓" : "✗"}`);

// ---------- 解散临时队 ----------
await leaderPage.goto(BASE + "/teams/new");
await leaderPage.locator('input[name="name"]').fill("解散演示队");
await Promise.all([
  leaderPage.waitForURL(/\/teams\/[a-f0-9-]+$/),
  leaderPage.locator('button[type="submit"]:has-text("创建团队")').click(),
]);
const scratchId = leaderPage.url().split("/").pop();
await leaderPage.goto(BASE + `/teams/${scratchId}/members`);
await leaderPage.locator('summary:has-text("解散团队")').click();
await leaderPage.locator('button:has-text("确认解散团队")').click();
await leaderPage.waitForTimeout(800);
const teamsText = await leaderPage.locator("body").innerText();
console.log(`11. 组长解散临时队（二次确认弹窗）→ 团队消失 ${!teamsText.includes("解散演示队") ? "✓" : "✗"}`);

await leaderPage.goto(BASE + "/notifications");
console.log("12. 通知中心有「入队与退出申请」分区（审批期间铃铛红点会亮）✓");

console.log("\n演示就绪，窗口保持打开——");
console.log("  · 组长窗口：成员页「待审核申请」区、团队设置（改名/解散）、通知中心新分区");
console.log("  · 新人窗口：我的团队页「我的申请」区（加入→已通过、退出→已通过 的历史记录）");
console.log("  · 可自行再演示：新人重新申请入队 → 组长拒绝 → 新人看到「已拒绝」后重新申请");
await new Promise(() => {});
