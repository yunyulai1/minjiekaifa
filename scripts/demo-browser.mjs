// 演示脚本（V3 个人化布局版）：在真实（非 headless）Edge 窗口里走一遍完整流程，边操作边截图
// 前置：dev server 运行在 localhost:3001（建议 DB_PATH=data/demo.db npm run dev -- --port 3001 用独立演示库）
// 运行：node scripts/demo-browser.mjs
// 结束后两个浏览器窗口保持打开，可直接手动继续点

import { chromium } from "playwright-core";
import fs from "node:fs";

const BASE = "http://localhost:3001";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const SHOTS = "C:/Users/yunyu/AppData/Local/Temp/claude-demo-shots";

fs.rmSync(SHOTS, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });
let n = 0;
const shot = (page, name) => {
  n++;
  return page.screenshot({ path: `${SHOTS}/${String(n).padStart(2, "0")}-${name}.png` });
};

function tomorrowPlus(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const browser = await chromium.launch({ executablePath: EDGE, headless: false });

// 各自独立 user-data-dir（带时间戳，避免上次运行残留的 Edge 占用配置锁）
const adminCtx = await browser.newContext({ userDataDir: `${SHOTS}/edge-admin-${Date.now()}` });
const memberCtx = await browser.newContext({ userDataDir: `${SHOTS}/edge-member-${Date.now()}` });

async function register(ctx, name, email) {
  const page = await ctx.newPage();
  await page.goto(BASE + "/register");
  await page.getByPlaceholder(/称呼|昵称/).fill(name);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("demo123456");
  // V3：注册后落地个人工作台
  await Promise.all([page.waitForURL("**/dashboard"), page.locator('button[type="submit"]').click()]);
  return page;
}

console.log("1. 注册演示账号（落地个人工作台）");
const adminPage = await register(adminCtx, "演示组长", "admin@demo.local");
const memberPage = await register(memberCtx, "演示组员", "member@demo.local");
await shot(adminPage, "组长-工作台-空状态");

console.log("2. 组长建团队");
await adminPage.goto(BASE + "/teams/new");
await adminPage.locator('input[name="name"]').fill("演示团队");
await Promise.all([
  adminPage.waitForURL(/\/teams\/[a-f0-9-]+$/),
  adminPage.locator('button[type="submit"]:has-text("创建团队")').click(),
]);
const teamId = adminPage.url().split("/").pop();
const invite = (await adminPage.locator("p.font-mono").textContent()).trim();
console.log("   团队:", teamId, "邀请码:", invite);

console.log("3. 组员用邀请码加入");
await memberPage.goto(BASE + "/teams");
await memberPage.locator('input[name="inviteCode"]').fill(invite);
await Promise.all([
  memberPage.waitForURL(`**/teams/${teamId}`),
  memberPage.locator('button[type="submit"]:has-text("加入团队")').click(),
]);
await shot(memberPage, "组员-团队-项目tab");

console.log("4. 组长建项目");
await adminPage.goto(BASE + `/teams/${teamId}`);
await adminPage.locator('input[name="name"]').fill("课程网站开发");
await adminPage.locator('input[name="description"]').fill("敏捷开发课设：三周内完成团队协作平台网站");
await adminPage.locator('input[name="startDate"]').fill(tomorrowPlus(-7));
await adminPage.locator('input[name="endDate"]').fill(tomorrowPlus(14));
await Promise.all([
  adminPage.waitForURL(/\/projects\/[a-f0-9-]+$/),
  adminPage.locator('button[type="submit"]:has-text("创建项目")').click(),
]);
const projectId = adminPage.url().split("/").pop();
await shot(adminPage, "组长-看板-空状态");

console.log("5. 组长发两个任务（双负责人 5 星 / 组员 3 星）");
async function createTask(page, title, desc, assignees, diff, urg, due) {
  await page.locator('input[name="title"]').fill(title);
  if (desc) await page.locator('input[name="description"]').fill(desc);
  for (const a of assignees) await page.getByLabel(a).check();
  await page.locator('select[name="difficulty"]').selectOption(String(diff));
  await page.locator('select[name="urgency"]').selectOption(String(urg));
  await page.locator('input[name="dueDate"]').fill(due);
  await Promise.all([
    page.waitForURL(`**/projects/${projectId}`),
    page.locator('button[type="submit"]:has-text("添加任务")').click(),
  ]);
}
await createTask(adminPage, "搭建页面骨架", "多页面导航 + 深色模式", ["演示组长", "演示组员"], 5, 5, tomorrowPlus(1));
await createTask(adminPage, "整理答辩 PPT", "讲清权限矩阵与星级权重", ["演示组员"], 3, 2, tomorrowPlus(3));
await shot(adminPage, "组长-看板-两任务");

console.log("6. 组长把「搭建页面骨架」置为已完成（进度 67%）");
{
  const card = adminPage.locator('div.rounded-xl').filter({ hasText: "搭建页面骨架" }).first();
  await card.locator('select[name="status"]').selectOption("done");
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    card.locator('button[type="submit"]:has-text("更新")').click(),
  ]);
  await shot(adminPage, "组长-看板-任务已完成");
}

console.log("7. 进度概览页（组长视角：进度 + 贡献度 + 分工明细）");
await adminPage.goto(BASE + `/projects/${projectId}/progress`);
await shot(adminPage, "组长-进度概览");

console.log("8. 文件库页：组长上传文件");
await adminPage.goto(BASE + `/projects/${projectId}/files`);
await adminPage.locator('input[name="file"]').setInputFiles({
  name: "需求文档.txt",
  mimeType: "text/plain",
  buffer: Buffer.from("演示：个人工作台 + 侧边栏导航 + 看板/进度概览/文件库三个独立页面。"),
});
await adminPage.locator('select[name="taskId"]').first().selectOption({ index: 1 });
await Promise.all([
  adminPage.waitForURL(`**/projects/${projectId}/files`),
  adminPage.locator('button[type="submit"]:has-text("上传文件")').click(),
]);
await shot(adminPage, "组长-文件库-已上传");

console.log("9. 组员视角：个人工作台 + 我的任务 + 看板（只见自己的任务、无星级）");
await memberPage.goto(BASE + "/dashboard");
await shot(memberPage, "组员-工作台-有任务有项目");
await memberPage.goto(BASE + "/my-tasks");
await shot(memberPage, "组员-我的任务页");
await memberPage.goto(BASE + `/projects/${projectId}`);
await shot(memberPage, "组员-看板-只见自己任务无星级");
await memberPage.goto(BASE + `/projects/${projectId}/progress`);
await shot(memberPage, "组员-进度概览-贡献度");

console.log("10. 讨论大厅：组员发言 @ 组长（验证发完留在讨论页）");
await memberPage.goto(BASE + `/teams/${teamId}/discussion`);
await memberPage.locator('textarea[name="content"]').fill("@演示组长 我的看板更新了，请查收文件库里的需求文档");
await Promise.all([
  memberPage.waitForURL(`**/teams/${teamId}/discussion`),
  memberPage.locator('button[type="submit"]:has-text("发送")').click(),
]);
await shot(memberPage, "组员-讨论大厅-已发言");

console.log("11. 组长工作台：提醒 + 最近 @ 我");
await adminPage.goto(BASE + "/dashboard");
await shot(adminPage, "组长-工作台-提醒与@我");

console.log("12. 成员列表页 + 深色模式");
await adminPage.goto(BASE + `/teams/${teamId}/members`);
await shot(adminPage, "组长-成员列表");
await adminPage.locator('button[title="切换到深色模式"]').click();
await adminPage.goto(BASE + "/dashboard");
await shot(adminPage, "组长-工作台-深色模式");
await adminPage.goto(BASE + `/projects/${projectId}`);
await shot(adminPage, "组长-看板-深色模式");
await adminPage.locator('button[title="切换到浅色模式"]').click();

console.log(`\n完成。截图在 ${SHOTS}，两个浏览器窗口保持打开可继续手动体验。`);
// 保持进程存活 → 两个窗口持续可用；关掉窗口后按 Ctrl+C 结束本脚本
await new Promise(() => {});
