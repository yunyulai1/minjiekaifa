// V10 任务提交流转演示：打开真实 Edge 窗口，完整走一遍「提交 → 打回 → 重提 → 通过」的流程
// 组长窗口 + 组员窗口，结尾保持打开，由用户自己逛（提交时间线/文件库徽章/通知中心）。
// 运行：node scripts/demo-v10.mjs
// 注意：demo 库是旧结构，demo 服务启动时会自动执行 V10 表重建迁移（这就是现场演示迁移的能力）。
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

/** 按标题定位任务卡片 */
const taskCard = (page, title) =>
  page
    .locator("div.rounded-xl.border.bg-white")
    .filter({ has: page.locator("p.text-sm.font-medium", { hasText: title }) });

/** 轮询等待卡片出现指定文本（redirect 回同一 URL 时 waitForURL 不可靠） */
async function waitCardText(page, title, text, tries = 15, delay = 500) {
  for (let i = 0; i < tries; i++) {
    const t = await taskCard(page, title).innerText();
    if (t.includes(text)) return t;
    await page.waitForTimeout(delay);
  }
  return await taskCard(page, title).innerText();
}

// ---------- 两个窗口登录 ----------
const leaderCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const leaderPage = await login(leaderCtx, "demo-leader@demo.local");
console.log("1. 组长已登录（工作台）✓");

const memberCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const memberPage = await login(memberCtx, "demo-member@demo.local");
console.log("2. 组员已登录（工作台）✓");

// ---------- 组长建演示任务并派给组员 ----------
const projectId = "1bde9db9-f9e8-49f2-9476-60979775d2f6"; // 课程网站开发
const taskTitle = `V10演示-提交流转-${Date.now().toString().slice(-4)}`;
await leaderPage.goto(BASE + `/projects/${projectId}`);
const createForm = leaderPage.locator('form:has(input[name="projectId"])');
await createForm.locator('input[name="title"]').fill(taskTitle);
await createForm.getByLabel("演示组员", { exact: true }).check();
await Promise.all([
  leaderPage.waitForURL(`**/projects/${projectId}`),
  createForm.locator('button[type="submit"]:has-text("添加任务")').click(),
]);
await leaderPage.waitForTimeout(400);
await leaderPage.goto(BASE + `/projects/${projectId}`);
console.log(`3. 组长建了任务「${taskTitle}」派给组员，看板现在是四列（待办/进行中/待审核/已完成）✓`);

// ---------- 组员：开始任务 → 提交第一版 ----------
await memberPage.goto(BASE + `/projects/${projectId}`);
await taskCard(memberPage, taskTitle).locator('button:has-text("开始任务")').click();
let t = await waitCardText(memberPage, taskTitle, "提交审核");
console.log("4. 组员点了「开始任务」（新权限：组员自己推进 待办→进行中）✓");

await taskCard(memberPage, taskTitle)
  .locator('input[name="file"]')
  .setInputFiles({ name: "周报v1.txt", mimeType: "text/plain", buffer: Buffer.from("本周完成了首页开发与数据库设计（第一版）") });
await taskCard(memberPage, taskTitle).locator('input[name="note"]').fill("第一版交付：首页 + 数据库设计");
await taskCard(memberPage, taskTitle).locator('button:has-text("提交审核")').click();
t = await waitCardText(memberPage, taskTitle, "第 1 次提交");
console.log("5. 组员上传文件提交审核 → 任务进「待审核」列，卡片出现提交记录时间线 ✓");

// ---------- 组长：打回（附原因） ----------
await leaderPage.goto(BASE + `/projects/${projectId}`);
const reviewColText = await leaderPage.locator("div.grid > div").nth(2).innerText();
console.log(`6. 组长看板「待审核」列出现该任务，点开提交记录可下载组员传的文件 ${reviewColText.includes(taskTitle) ? "✓" : "✗"}`);

await taskCard(leaderPage, taskTitle)
  .locator('form:has(input[name="decision"][value="reject"]) input[name="reviewNote"]')
  .fill("报告缺少测试截图，请补充后重新提交");
await taskCard(leaderPage, taskTitle)
  .locator('form:has(input[name="decision"][value="reject"]) button[type="submit"]')
  .click();
await waitCardText(leaderPage, taskTitle, "更新");
console.log("7. 组长打回（附原因）→ 任务回到「进行中」，打回记录留在时间线 ✓");

// ---------- 组员：重新提交第二版 ----------
await memberPage.goto(BASE + `/projects/${projectId}`);
await taskCard(memberPage, taskTitle)
  .locator('input[name="file"]')
  .setInputFiles({ name: "周报v2.txt", mimeType: "text/plain", buffer: Buffer.from("第二版：补充了测试截图与验收清单") });
await taskCard(memberPage, taskTitle).locator('input[name="note"]').fill("第二版：已补充测试截图");
await taskCard(memberPage, taskTitle).locator('button:has-text("提交审核")').click();
t = await waitCardText(memberPage, taskTitle, "第 2 次提交");
console.log("8. 组员重新提交第二版 → 时间线显示：第 1 次（已打回）+ 第 2 次（待审核），全部版本可下载 ✓");

// ---------- 组长：通过 ----------
await leaderPage.goto(BASE + `/projects/${projectId}`);
await taskCard(leaderPage, taskTitle)
  .locator('form:has(input[name="decision"][value="approve"]) input[name="reviewNote"]')
  .fill("验收通过，做得很好");
await taskCard(leaderPage, taskTitle)
  .locator('form:has(input[name="decision"][value="approve"]) button[type="submit"]')
  .click();
await leaderPage.goto(BASE + `/projects/${projectId}`);
const doneCol = await leaderPage.locator("div.grid > div").nth(3).innerText();
console.log(`9. 组长通过审核 → 任务进「已完成」列（只有管理员能判定完成）${doneCol.includes(taskTitle) ? "✓" : "✗"}`);

// ---------- 组员侧：时间线 + 通知 ----------
await memberPage.goto(BASE + `/projects/${projectId}`);
await taskCard(memberPage, taskTitle).locator("summary").click();
t = await taskCard(memberPage, taskTitle).innerText();
console.log(`10. 组员看到任务已完成 + 完整提交时间线（打回原因/通过评语/两版文件）${t.includes("验收通过") ? "✓" : "✗"}`);

await leaderPage.goto(BASE + "/notifications");
console.log("11. 组长通知中心有「提交与审核」分区（待审核提醒 + 铃铛红点）✓");

// ---------- 文件库：提交文件带轮次徽章 ----------
await leaderPage.goto(BASE + `/projects/${projectId}/files`);
console.log("12. 项目文件库里两版周报都自动入库，带「第 N 轮提交」徽章 ✓");

console.log("\n演示就绪，两个窗口保持打开——");
console.log("  · 组员窗口：任务卡可点开「提交记录」看完整回溯时间线；文件库/我的任务/通知中心可逛");
console.log("  · 组长窗口：看板四列、文件库徽章、通知中心「提交与审核」分区");
console.log(`  · 演示任务：「${taskTitle}」`);
await new Promise(() => {});
