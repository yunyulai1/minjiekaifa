// V7 演示：任务依赖（前置勾选/阻塞徽章/服务端拦截/解锁通知）+ 讨论关联任务（#徽章/卡片汇总）
// 前置：生产服务器运行在 localhost:3001（demo 库，含演示队与项目）
// 运行：node scripts/demo-v7.mjs
// 注意：demo 组员账号只能注册一次，重跑脚本会自动转为登录；任务可重复创建，重复运行会积累演示任务
import { chromium } from "playwright-core";

const BASE = "http://localhost:3001";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const browser = await chromium.launch({ executablePath: EDGE, headless: false });

/** 按标题精确定位任务卡片（标题 p 唯一匹配，避免命中前置徽章/表单里的同名文本） */
function taskCard(page, title) {
  return page
    .locator("div.rounded-xl.border.bg-white")
    .filter({ has: page.locator("p.text-sm.font-medium", { hasText: title }) });
}

// ---------- 1. 组长登录（演示队/项目已在 V5 建好） ----------
const leaderCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const leaderPage = await leaderCtx.newPage();
await leaderPage.goto(BASE + "/login");
await leaderPage.locator('input[type="email"]').fill("demo-leader@demo.local");
await leaderPage.locator('input[type="password"]').fill("demo123456");
await Promise.all([
  leaderPage.waitForURL("**/dashboard"),
  leaderPage.locator('button[type="submit"]').click(),
]);
console.log("1. 演示组长已登录 ✓");

await leaderPage.goto(BASE + "/teams");
const teamHref = await leaderPage.evaluate(() => {
  const hrefs = [...document.querySelectorAll('a[href^="/teams/"]')]
    .map((a) => a.getAttribute("href"))
    .filter((h) => /^\/teams\/[a-f0-9-]+$/.test(h ?? ""));
  return hrefs[0];
});
await leaderPage.goto(BASE + teamHref);
const projectHref = await leaderPage.evaluate(() => {
  const hrefs = [...document.querySelectorAll('a[href^="/projects/"]')]
    .map((a) => a.getAttribute("href"))
    .filter((h) => /^\/projects\/[a-f0-9-]+$/.test(h ?? ""));
  return hrefs[0];
});
if (!projectHref) {
  console.log("演示队里还没有项目，请先在团队页手动建一个项目再重跑");
  await new Promise(() => {});
}
const projectId = projectHref.split("/").pop();
const teamId = teamHref.split("/").pop();

// ---------- 2. 组员登录（已注册则直接登录） ----------
const memberCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const memberPage = await memberCtx.newPage();
await memberPage.goto(BASE + "/login");
await memberPage.locator('input[type="email"]').fill("demo-member@demo.local");
await memberPage.locator('input[type="password"]').fill("demo123456");
await Promise.all([
  memberPage.waitForURL("**/dashboard"),
  memberPage.locator('button[type="submit"]').click(),
]);
// 确保在演示队中（幂等：已是成员则跳过）
const invite = (await leaderPage.evaluate(() =>
  document.querySelector("p.font-mono")?.textContent?.trim()
)) ?? "";
await memberPage.goto(BASE + "/teams");
if ((await memberPage.content()).includes('name="inviteCode"')) {
  await memberPage.locator('input[name="inviteCode"]').fill(invite);
  await memberPage.locator('button[type="submit"]:has-text("加入团队")').click();
  await memberPage.waitForTimeout(1200);
}
console.log("2. 演示组员已登录且在演示队中 ✓");

// ---------- 3. 组长创建前置任务 ----------
const suffix = Date.now().toString().slice(-4);
const titleA = `V7演示-前置任务${suffix}`;
const titleB = `V7演示-后继任务${suffix}`;
await leaderPage.goto(BASE + `/projects/${projectId}`);
const createForm = leaderPage.locator('form:has(input[name="projectId"])');
await createForm.locator('input[name="title"]').fill(titleA);
await createForm.getByLabel("演示组员", { exact: true }).check();
await Promise.all([
  leaderPage.waitForURL(`**/projects/${projectId}`),
  createForm.locator('button[type="submit"]:has-text("添加任务")').click(),
]);
await leaderPage.waitForTimeout(1200);
console.log(`3. 组长创建前置任务「${titleA}」（负责人：演示组员）✓`);

// ---------- 4. 创建后继任务并勾选前置 → 阻塞徽章 ----------
await leaderPage.goto(BASE + `/projects/${projectId}`);
const form2 = leaderPage.locator('form:has(input[name="projectId"])');
await form2.locator('input[name="title"]').fill(titleB);
await form2.getByLabel("演示组员", { exact: true }).check();
await form2
  .locator(`fieldset:has(legend:text("前置任务")) label:has-text("${titleA}") input[type="checkbox"]`)
  .check();
await Promise.all([
  leaderPage.waitForURL(`**/projects/${projectId}`),
  form2.locator('button[type="submit"]:has-text("添加任务")').click(),
]);
await leaderPage.waitForTimeout(2500);
console.log(`4. 创建后继任务「${titleB}」并勾选前置 → 卡片出现 ⏳ 前置徽章 + ⛔ 等待前置完成`);
await leaderPage.waitForTimeout(2000);

// ---------- 5. 强制标记完成 → 服务端拒绝 ----------
const dCard = taskCard(leaderPage, titleB);
await dCard.locator('select[name="status"]').evaluate((sel) => {
  sel.querySelector('option[value="done"]').disabled = false;
  sel.value = "done";
});
await Promise.all([
  leaderPage.waitForURL(`**/projects/${projectId}?error=*`),
  dCard.locator('button[type="submit"]:has-text("更新")').click(),
]);
await leaderPage.waitForTimeout(2500);
console.log("5. 强行把后继任务标记完成 → 服务端拒绝，页面顶部出现错误提示（宽松阻塞：可先进行中，不可完成）");
await leaderPage.waitForTimeout(2500);

// ---------- 6. 完成前置 → 徽章变 ✓ ----------
await leaderPage.goto(BASE + `/projects/${projectId}`);
const cCard = taskCard(leaderPage, titleA);
await cCard.locator('select[name="status"]').selectOption("done");
await Promise.all([
  leaderPage.waitForURL(`**/projects/${projectId}`),
  cCard.locator('button[type="submit"]:has-text("更新")').click(),
]);
await leaderPage.waitForTimeout(2500);
console.log("6. 前置任务标记完成 → 后继任务徽章变 ✓，阻塞解除，可以直接完成了");
await leaderPage.waitForTimeout(2000);

// ---------- 7. 组员窗口：任务解锁通知 ----------
await memberPage.goto(BASE + "/notifications");
await memberPage.waitForTimeout(2500);
console.log("7. 组员通知中心：🔓 任务解锁分区「可以开工了」，铃铛红点计数包含解锁通知");
await memberPage.waitForTimeout(2500);

// ---------- 8. 组员在聊天室发消息并关联任务 ----------
await memberPage.goto(BASE + `/teams/${teamId}/discussion`);
await memberPage.locator('textarea[name="content"]').fill(`「${titleB}」交付说明：原型已经按需求完成，请组长查收`);
await memberPage.locator('select[name="taskId"]').selectOption({ label: titleB });
await Promise.all([
  memberPage.waitForURL(`**/discussion`),
  memberPage.locator('button[type="submit"]:has-text("发送")').click(),
]);
await memberPage.waitForTimeout(2000);
console.log("8. 组员在聊天室发言并关联任务 → 消息带 #任务名 徽章，点击可直达项目看板");
await memberPage.waitForTimeout(2000);

// ---------- 9. 组长看板：任务卡片汇总聊天消息 ----------
await leaderPage.goto(BASE + `/projects/${projectId}`);
await taskCard(leaderPage, titleB).scrollIntoViewIfNeeded();
console.log("9. 组长看板：后继任务卡片讨论区已汇总这条聊天消息（带「团队聊天室」来源标记）");
await leaderPage.waitForTimeout(3000);

// ---------- 收尾：两窗口保持打开 ----------
await memberPage.goto(BASE + "/notifications");
console.log("演示完成：组长窗口（任务看板）+ 组员窗口（通知中心）保持打开，可手动继续体验");
await new Promise(() => {});
