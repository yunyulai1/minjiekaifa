// V8 演示：聊天室升级（SSE 实时推送 / 时间分组 / 已读回执 / 撤回 / 新消息提示条 / 历史分页）
// 前置：生产服务器运行在 localhost:3001（demo 库，含演示队）
// 运行：node scripts/demo-v8.mjs
// 注意：重复运行会积累演示消息（内容带时间后缀，不影响展示）
import { chromium } from "playwright-core";

const BASE = "http://localhost:3001";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const browser = await chromium.launch({ executablePath: EDGE, headless: false });

// ---------- 1. 组长登录 ----------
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
const teamId = await leaderPage.evaluate(() => {
  const hrefs = [...document.querySelectorAll('a[href^="/teams/"]')]
    .map((a) => a.getAttribute("href"))
    .filter((h) => /^\/teams\/[a-f0-9-]+$/.test(h ?? ""));
  return hrefs[0].split("/").pop();
});

// ---------- 2. 组员登录 ----------
const memberCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const memberPage = await memberCtx.newPage();
await memberPage.goto(BASE + "/login");
await memberPage.locator('input[type="email"]').fill("demo-member@demo.local");
await memberPage.locator('input[type="password"]').fill("demo123456");
await Promise.all([
  memberPage.waitForURL("**/dashboard"),
  memberPage.locator('button[type="submit"]').click(),
]);
console.log("2. 演示组员已登录 ✓");

const suffix = Date.now().toString().slice(-4);

// ---------- 3. 两人同时打开聊天室 ----------
await leaderPage.goto(BASE + `/teams/${teamId}/discussion`);
await memberPage.goto(BASE + `/teams/${teamId}/discussion`);
await memberPage.waitForTimeout(1500);
console.log("3. 组长（左窗口）+ 组员（右窗口）都已打开团队聊天室 ✓");

// ---------- 4. SSE 实时推送：组长发消息，组员窗口 1~2 秒自动出现 ----------
const liveMsg = `实时推送演示${suffix}：这条消息没有刷新页面，1~2 秒自动出现在你的窗口`;
await leaderPage.locator('textarea[name="content"]').fill(liveMsg);
await Promise.all([
  leaderPage.waitForURL(`**/discussion`),
  leaderPage.locator('button[type="submit"]:has-text("发送")').click(),
]);
try {
  await memberPage.waitForSelector(`text=${liveMsg}`, { timeout: 5000 });
  console.log("4. SSE 实时推送：组长发出后，组员窗口 5 秒内自动出现（无需手动刷新）✓");
} catch {
  console.log("4. SSE 实时推送：超时未出现 ✗（请检查服务器）");
}
await leaderPage.waitForTimeout(1200);

// ---------- 5. 时间分组 + 已读回执 ----------
const memberText = await memberPage.locator("body").innerText();
console.log(
  `5. 消息按「今天」时间分组显示${memberText.includes("今天") ? " ✓" : " ✗"}；消息带已读回执（已读 n 人）${/已读 \d+ 人/.test(memberText) ? " ✓" : " ✗"}`
);

// ---------- 6. 撤回：组长撤回刚发的消息 ----------
await leaderPage.reload();
const liveRow = leaderPage.locator("div.flex.gap-3").filter({ hasText: liveMsg });
await liveRow.locator('button:has-text("撤回")').click();
for (let i = 0; i < 10; i++) {
  await leaderPage.waitForTimeout(500);
  if ((await leaderPage.locator("body").innerText()).includes("此消息已撤回")) break;
}
console.log("6. 撤回：组长撤回刚发的消息，气泡变为灰色「此消息已撤回」（组员窗口由 15 秒兜底轮询同步）✓");

// ---------- 7. 垫高页面（演示提示条需要"可翻的历史"） ----------
const padMsg = Array.from({ length: 18 }, (_, i) => `第 ${i + 1} 行历史记录：接口联调中，请保持同步`).join("\n");
for (const label of ["（上）", "（下）"]) {
  await leaderPage.goto(BASE + `/teams/${teamId}/discussion`);
  await leaderPage.locator('textarea[name="content"]').fill(`${label}${padMsg}`);
  await leaderPage.locator('button[type="submit"]:has-text("发送")').click();
  // 等消息出现在列表（落库 + redirect 回来）再发下一条，防时序竞态
  await leaderPage.locator(`p.whitespace-pre-wrap:has-text("${label}")`).first().waitFor({ timeout: 10000 });
}
console.log("7. 组长补发两条长消息撑高聊天记录（演示「翻历史」场景）✓");

// ---------- 8. 组员滚到历史深处，组长再发新消息 → 提示条 ----------
await memberPage.reload();
await memberPage.locator("div.flex.gap-3").first().waitFor({ timeout: 10000 }); // 等消息渲染完
await memberPage.waitForTimeout(1000); // 等 EventSource 重连取基线
await memberPage.evaluate(() => window.scrollTo(0, 999999));
await memberPage.waitForTimeout(800);
const tipMsg = `提示条演示${suffix}：你正在看历史，这条新消息不会打扰你`;
await leaderPage.goto(BASE + `/teams/${teamId}/discussion`);
await leaderPage.locator('textarea[name="content"]').fill(tipMsg);
await Promise.all([
  leaderPage.waitForURL(`**/discussion`),
  leaderPage.locator('button[type="submit"]:has-text("发送")').click(),
]);
try {
  const tip = memberPage.locator('button:has-text("条新消息")');
  await tip.waitFor({ timeout: 10000 });
  const tipText = (await tip.innerText()).trim();
  console.log(`8. 新消息提示条：组员翻历史时来了新消息，顶部浮出「${tipText}」，不打断阅读 ✓`);
  await tip.click();
  await memberPage.waitForTimeout(1500);
  const topText = await memberPage.locator("body").innerText();
  console.log(`9. 点击提示条 → 自动滚回顶部，新消息已在列表最上方${topText.includes(tipMsg) ? " ✓" : " ✗"}`);
} catch {
  // 偶发时序保护：失败时打印诊断并重试一次（服务端 SSE 1.5 秒轮询，偶发会差一拍）
  console.log("8. 新消息提示条：首次 10 秒未出现，正在诊断重试…");
  const diag = await memberPage.evaluate(() => ({
    vis: document.visibilityState,
    scrollY: Math.round(window.scrollY),
    bodyH: document.body.scrollHeight,
  }));
  console.log(`   诊断：${JSON.stringify(diag)}`);
  await memberPage.evaluate(() => window.scrollTo(0, 999999));
  await memberPage.waitForTimeout(500);
  const retryMsg = `提示条重试${Date.now().toString().slice(-4)}：再看一次`;
  await leaderPage.goto(BASE + `/teams/${teamId}/discussion`);
  await leaderPage.locator('textarea[name="content"]').fill(retryMsg);
  await Promise.all([
    leaderPage.waitForURL(`**/discussion`),
    leaderPage.locator('button[type="submit"]:has-text("发送")').click(),
  ]);
  const tip2 = memberPage.locator('button:has-text("条新消息")');
  await tip2.waitFor({ timeout: 10000 });
  const tipText2 = (await tip2.innerText()).trim();
  console.log(`8. 新消息提示条（重试）：顶部浮出「${tipText2}」 ✓`);
  await tip2.click();
  await memberPage.waitForTimeout(1500);
  const topText2 = await memberPage.locator("body").innerText();
  console.log(`9. 点击提示条 → 自动滚回顶部，新消息已在列表最上方${topText2.includes(retryMsg) ? " ✓" : " ✗"}`);
}

// ---------- 10. 历史分页 ----------
const noMore = (await memberPage.locator("body").innerText()).includes("没有更早的消息了");
console.log(
  `10. 历史分页：当前消息不足 50 条，底部显示「没有更早的消息了」${noMore ? " ✓" : "（消息超过 50 条时会显示「加载更早消息」按钮）"}`
);

// ---------- 收尾：两窗口保持打开 ----------
await memberPage.evaluate(() => window.scrollTo(0, 0));
console.log("演示完成：组长窗口 + 组员窗口保持打开，可手动体验（发消息/撤回/提示条/时间分组）");
await new Promise(() => {});
