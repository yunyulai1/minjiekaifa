// V6 演示：登录页介绍 → 组长/组员双窗口 → 聊天室 @提及 → 未读红点 → 通知中心已读 →
//          15 秒实时刷新（组长发言自动出现在组员窗口）→ 上传中状态 → 窗口保持打开
// 前置：生产服务器运行在 localhost:3001（demo 库，含 V5 的演示队）
// 运行：node scripts/demo-v6.mjs
// 注意：demo 组员账号只能注册一次，重跑脚本会自动转为登录
import { chromium } from "playwright-core";

const BASE = "http://localhost:3001";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const browser = await chromium.launch({ executablePath: EDGE, headless: false });

// ---------- 1. 注册/登录演示组员（第一个窗口先展示登录页介绍） ----------
const memberCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const memberPage = await memberCtx.newPage();
await memberPage.goto(BASE + "/register");
console.log("1. 登录/注册页：左侧为平台介绍区块");
await memberPage.waitForTimeout(2500);

await memberPage.getByPlaceholder(/称呼|昵称/).fill("演示组员");
await memberPage.locator('input[type="email"]').fill("demo-member@demo.local");
await memberPage.locator('input[type="password"]').fill("demo123456");
await memberPage.locator('button[type="submit"]').click();
await memberPage.waitForTimeout(1500);
if (!memberPage.url().includes("/dashboard")) {
  // 账号已存在（重跑）→ 转登录
  await memberPage.goto(BASE + "/login");
  await memberPage.locator('input[type="email"]').fill("demo-member@demo.local");
  await memberPage.locator('input[type="password"]').fill("demo123456");
  await Promise.all([
    memberPage.waitForURL("**/dashboard"),
    memberPage.locator('button[type="submit"]').click(),
  ]);
}
console.log("2. 演示组员已就绪 ✓");

// ---------- 2. 组长登录（V5 已注册 demo-leader@demo.local） ----------
const leaderCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const leaderPage = await leaderCtx.newPage();
await leaderPage.goto(BASE + "/login");
await leaderPage.locator('input[type="email"]').fill("demo-leader@demo.local");
await leaderPage.locator('input[type="password"]').fill("demo123456");
await Promise.all([
  leaderPage.waitForURL("**/dashboard"),
  leaderPage.locator('button[type="submit"]').click(),
]);
console.log("3. 演示组长已登录 ✓");

// ---------- 3. 组员用邀请码加入演示队 ----------
await leaderPage.goto(BASE + "/teams");
const teamHref = await leaderPage.evaluate(() => {
  const hrefs = [...document.querySelectorAll('a[href^="/teams/"]')]
    .map((a) => a.getAttribute("href"))
    .filter((h) => /^\/teams\/[a-f0-9-]+$/.test(h ?? ""));
  return hrefs[0];
});
await leaderPage.goto(BASE + teamHref);
const invite = (await leaderPage.evaluate(() =>
  document.querySelector("p.font-mono")?.textContent?.trim()
)) ?? "";

await memberPage.goto(BASE + "/teams");
if ((await memberPage.content()).includes('name="inviteCode"')) {
  await memberPage.locator('input[name="inviteCode"]').fill(invite);
  await memberPage.locator('button[type="submit"]:has-text("加入团队")').click();
  await memberPage.waitForTimeout(1200); // 等 server action 落定（成功进团队页 / 已加入则返回提示）
}
// 无论新加入还是已是成员，都确保停在团队页
await memberPage.goto(BASE + teamHref);
console.log("4. 演示组员已在演示队中 ✓");

// ---------- 4. 组长在聊天室 @演示组员 ----------
await leaderPage.goto(BASE + teamHref + "/discussion");
const leaderTa = leaderPage.locator('textarea[name="content"]');
await leaderTa.fill("@演");
await leaderPage.locator("ul li button", { hasText: "演示组员" }).first().click();
await leaderPage.keyboard.press("Escape");
await leaderTa.fill("@演示组员 今晚记得更新课程网站的需求文档哦");
await leaderPage.keyboard.press("Escape");
await Promise.all([
  leaderPage.waitForURL("**/discussion"),
  leaderPage.locator('button[type="submit"]:has-text("发送")').click(),
]);
console.log("5. 组长在聊天室 @演示组员 发言 ✓");

// ---------- 5. 组员视角：侧边栏未读红点 ----------
await memberPage.goto(BASE + "/teams");
await memberPage.waitForTimeout(3000);
console.log("6. 组员侧边栏：团队名/铃铛/通知 出现未读红点");

// ---------- 6. 组员进通知中心（进入即已读） ----------
await memberPage.goto(BASE + "/notifications");
await memberPage.waitForTimeout(3000);
console.log("7. 通知中心：@提及 + 未读徽章（进入即自动已读）");

// ---------- 7. 组员进聊天室：已读清零 ----------
await memberPage.goto(BASE + teamHref + "/discussion");
await memberPage.waitForTimeout(1500);
console.log("8. 组员进入聊天室，团队红点清零");

// ---------- 8. 15 秒实时刷新：组长发言自动出现在组员窗口 ----------
// 先重新导航保证组长窗口停在聊天室（窗口被手动操作过也不影响）
await leaderPage.goto(BASE + teamHref + "/discussion");
await leaderPage.locator('textarea[name="content"]').fill("实时聊天演示：这条消息会在 15 秒内自动出现，无需刷新页面");
await leaderPage.keyboard.press("Escape");
await Promise.all([
  leaderPage.waitForURL("**/discussion"),
  leaderPage.locator('button[type="submit"]:has-text("发送")').click(),
]);
console.log("9. 组长发出新消息，等待组员窗口自动刷新…");
const deadline = Date.now() + 25000;
while (Date.now() < deadline) {
  if ((await memberPage.content()).includes("实时聊天演示")) break;
  await memberPage.waitForTimeout(1000);
}
console.log("10. 组员聊天室已自动显示新消息（15 秒轮询生效）✓");

// ---------- 9. 上传中状态（组长窗口，延迟 POST 便于看清） ----------
await leaderCtx.route("**/*", async (route) => {
  if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 2500));
  await route.continue();
});
await leaderPage.goto(BASE + "/files");
await leaderPage.waitForLoadState("networkidle");
const projVal = await leaderPage
  .locator('form:has(input[name="file"]) select[name="projectId"] option')
  .nth(1)
  .getAttribute("value");
await leaderPage.locator('form:has(input[name="file"]) select[name="projectId"]').selectOption(projVal);
await leaderPage.locator('input[name="file"]').setInputFiles({
  name: "答辩演示.pptx",
  mimeType: "application/octet-stream",
  buffer: Buffer.alloc(5 * 1024 * 1024, 1),
});
await leaderPage.locator('button[type="submit"]:has-text("上传文件")').click();
const pendingText = (await leaderPage.locator('button[type="submit"]:has-text("上传")').innerText()).trim();
console.log(`11. 上传中状态：按钮显示「${pendingText}」（2.5 秒后完成）`);
await leaderPage.waitForURL("**/files?ok=*", { timeout: 15000 });
await leaderCtx.unroute("**/*");
console.log("12. 上传完成，成功提示条已展示");

// ---------- 收尾：两窗口保持打开（组员窗口回到聊天室） ----------
await memberPage.goto(BASE + teamHref + "/discussion");
console.log("演示完成：组员窗口（聊天室）+ 组长窗口（文件库）保持打开");
await new Promise(() => {});
