// 三账号浏览器端到端权限矩阵验证（真实浏览器环境：headless Edge + CDP）
// 前置：dev server 运行在 localhost:3002 且使用独立测试库（DB_PATH=data/e2e-test.db npm run dev -- --port 3002）
// 运行：node scripts/e2e-browser.mjs
// 覆盖：注册（落地个人工作台）/侧边栏导航/工作台与我的任务页、建队/邀请码加入/建项目/发任务（星级+多负责人）、
//       组员可见性（无星级无控件）、越权 action 重放（服务器端拒绝）、文件上传/下载/越权删除/本人删除、
//       讨论 @提及 + 铃铛红点、截止提醒（48h）、管理员改状态 → 组员只读视角、
//       V7 任务依赖（阻塞拦截/解锁通知/环检测）、讨论关联任务（徽章/卡片汇总/越权拒绝）、
//       V8 聊天室升级（时间分组/已读回执/SSE 实时推送/撤回及 @提及连带/历史分页提示）、
//       V10 任务提交流转（开始任务/提交审核/补充提交/管理员通过/打回/提交记录可回溯/越权重放）、
//       V11 组织管理（入队审批/拒绝重申请/改名/退队审批/唯一管理员保护/解散团队/越权重放）

import { chromium } from "playwright-core";

const BASE = "http://localhost:3002";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
let passed = 0;
let failed = 0;

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/** React SSR 会在相邻文本间插入 <!-- -->，比较前先去掉 */
const norm = (html) => html.replace(/<!-- -->/g, "");

function tomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 在页面内以当前会话 fetch 重放某 Server Action（同源、带 cookie） */
async function replayAction(page, path, actionId, fields) {
  return page.evaluate(
    async ({ path, actionId, fields }) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) {
        if (Array.isArray(v)) for (const x of v) fd.append(k, x);
        else fd.append(k, v);
      }
      const res = await fetch(path, {
        method: "POST",
        headers: { "Next-Action": actionId },
        body: fd,
        redirect: "manual",
      });
      return res.status;
    },
    { path, actionId, fields }
  );
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });

const adminCtx = await browser.newContext();
const m1Ctx = await browser.newContext();
const m2Ctx = await browser.newContext();
const anonCtx = await browser.newContext();

console.log("=== 1. 注册三账号（含登录页介绍 V5）===");
{
  const pre = await adminCtx.newPage();
  await pre.goto(BASE + "/register");
  const html = norm(await pre.content());
  check("注册页有平台介绍区块", html.includes("高校小组协作平台") && html.includes("任务看板") && html.includes("实时聊天室"));
  await pre.close();
}
async function register(ctx, name, email) {
  const page = await ctx.newPage();
  await page.goto(BASE + "/register");
  await page.getByPlaceholder(/称呼|昵称/).fill(name);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("test123456");
  await Promise.all([page.waitForURL("**/dashboard"), page.locator('button[type="submit"]').click()]);
  check(`注册 ${name} 并落地 /dashboard`, page.url().endsWith("/dashboard"));
  return page;
}
const adminPage = await register(adminCtx, "组长", "admin@test.com");
const m1Page = await register(m1Ctx, "小张", "m1@test.com");
const m2Page = await register(m2Ctx, "小李", "m2@test.com");

console.log("=== 2. 建队 + 邀请码加入 ===");
let teamId, projectId, taskId, fileId;
{
  await adminPage.goto(BASE + "/teams/new");
  await adminPage.locator('input[name="name"]').fill("测试队");
  await Promise.all([
    adminPage.waitForURL(/\/teams\/[a-f0-9-]+$/),
    adminPage.locator('button[type="submit"]:has-text("创建团队")').click(),
  ]);
  teamId = adminPage.url().split("/").pop();
  check("创建团队成功", !!teamId);
}
{
  const invite = await adminPage.evaluate(() =>
    document.querySelector("p.font-mono")?.textContent?.trim()
  );
  check("拿到邀请码", /^[A-Z0-9]{8}$/.test(invite ?? ""), invite);
  // V11：输码不再直接入队，先提交申请
  for (const [p, who] of [[m1Page, "小张"], [m2Page, "小李"]]) {
    await p.goto(BASE + "/teams");
    await p.locator('input[name="inviteCode"]').fill(invite);
    await Promise.all([
      p.waitForURL(/\/teams\?ok=/),
      p.locator('button[type="submit"]:has-text("提交入队申请")').click(),
    ]);
    check(`${who} 提交入队申请成功`, norm(await p.content()).includes("等待管理员审核"));
  }
  // 审批前组员访问团队页被挡回 /teams
  await m1Page.goto(BASE + `/teams/${teamId}`);
  check("审批前组员访问团队页被挡", m1Page.url().endsWith("/teams"));
  // 管理员在成员页看到 2 条待审核申请并逐一通过
  await adminPage.goto(BASE + `/teams/${teamId}/members`);
  check("管理员看到 2 条待审核入队申请", (await adminPage.locator('button:has-text("通过")').count()) === 2);
  for (let i = 0; i < 2; i++) {
    await adminPage.locator('button:has-text("通过")').first().click();
    await adminPage.waitForTimeout(500);
    await adminPage.goto(BASE + `/teams/${teamId}/members`);
  }
  for (const [p, who] of [[m1Page, "小张"], [m2Page, "小李"]]) {
    await p.goto(BASE + `/teams/${teamId}`);
    check(`${who} 审批通过后可进团队页`, p.url().includes(teamId));
  }
}

console.log("=== 3. 管理员建项目 ===");
{
  await adminPage.goto(BASE + `/teams/${teamId}`);
  await adminPage.locator('input[name="name"]').fill("测试项目");
  await Promise.all([
    adminPage.waitForURL(/\/projects\/[a-f0-9-]+$/),
    adminPage.locator('button[type="submit"]:has-text("创建项目")').click(),
  ]);
  projectId = adminPage.url().split("/").pop();
  check("创建项目成功", !!projectId);
}

console.log("=== 3.5 个人工作台 + 侧边栏（V3）===");
{
  await adminPage.goto(BASE + "/dashboard");
  let html = norm(await adminPage.content());
  check("工作台显示我参与的项目", html.includes("我参与的项目") && html.includes("测试项目"));
  check("侧边栏有团队项目树", html.includes("团队项目") && html.includes("测试队"));
  check("侧边栏有个人导航", html.includes("工作台") && html.includes("我的任务") && html.includes("文件库") && html.includes("通知") && html.includes("我的团队"));
  check("侧边栏有用户卡片", html.includes("组长"));
  await m1Page.goto(BASE + "/dashboard");
  html = norm(await m1Page.content());
  check("小张工作台有 KPI 待办卡", html.includes("待办") && html.includes("完成率"));
}

console.log("=== 4. 管理员发任务（双负责人 + 5 星 + 明天截止）===");
{
  await adminPage.goto(BASE + `/projects/${projectId}`);
  await adminPage.locator('input[name="title"]').first().fill("写测试报告");
  await adminPage.locator('input[name="description"]').first().fill("e2e 验证任务");
  await adminPage.getByLabel("小张").check();
  await adminPage.getByLabel("小李").check();
  await adminPage.locator('select[name="difficulty"]').selectOption("5");
  await adminPage.locator('select[name="urgency"]').selectOption("5");
  await adminPage.locator('input[name="dueDate"]').fill(tomorrow());
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    adminPage.locator('button[type="submit"]:has-text("添加任务")').click(),
  ]);
  await adminPage.reload();
  check("任务已创建", await adminPage.locator('text=写测试报告').count() > 0);
  const html = norm(await adminPage.content());
  taskId = html.match(/name="taskId" value="([a-f0-9-]+)"/)?.[1];
  check("管理员卡上有 5 星徽章", html.includes("难★★★★★") && html.includes("急★★★★★"));
  check("管理员看板页有新建/编辑入口", html.includes("新建任务") && html.includes("编辑任务"));
  await adminPage.goto(BASE + `/projects/${projectId}/progress`);
  check("管理员进度页有成员分工", norm(await adminPage.content()).includes("成员分工"));
}

console.log("=== 4.5 我的任务页（V3）===");
{
  await m1Page.goto(BASE + "/my-tasks");
  let html = norm(await m1Page.content());
  check("小张我的任务页有任务", html.includes("写测试报告"));
  check("我的任务页显示项目来源", html.includes("测试项目") && html.includes("测试队"));
  await m1Page.goto(BASE + "/dashboard");
  // V9 hero 里数字用 span 单独放大，HTML 源文本被标签断开 → 用 innerText（用户可见文本）断言
  check(
    "小张工作台问候语显示 1 项待处理",
    (await m1Page.locator("body").innerText()).includes("1 项任务待处理")
  );
  await m2Page.goto(BASE + "/my-tasks");
  check("小李我的任务页也有任务", norm(await m2Page.content()).includes("写测试报告"));
}

console.log("=== 5. 组员可见性 ===");
{
  await m1Page.goto(BASE + `/projects/${projectId}`);
  const html = norm(await m1Page.content());
  check("小张看到自己的任务", html.includes("写测试报告"));
  check("小张页无星级字符", !html.includes("★"));
  check("小张页无状态控件", !html.includes('name="status"'));
  check("小张页无删除/编辑入口", !html.includes("编辑任务") && !html.includes("删除"));
  check("小张页无成员分工", !html.includes("成员分工"));
  check("小张页有通知铃铛入口", html.includes('href="/notifications"'));
  await m1Page.goto(BASE + `/projects/${projectId}/progress`);
  check("小张页有贡献度", norm(await m1Page.content()).includes("成员贡献度"));
}
{
  await m2Page.goto(BASE + `/projects/${projectId}`);
  const html = norm(await m2Page.content());
  check("小李也看到自己被分配的任务", html.includes("写测试报告"));
  check("小李页同样无星级/控件", !html.includes("★") && !html.includes('name="status"'));
}

console.log("=== 6. 越权 action 重放（服务器端拒绝）===");
{
  await adminPage.goto(BASE + `/projects/${projectId}`);
  // 小张拿管理员页的 createTaskAction ID 重放
  const createActionId = await adminPage.evaluate(() => {
    const f = [...document.querySelectorAll("form")].find((x) => x.querySelector('input[name="title"]'));
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  const status = await replayAction(m1Page, `/projects/${projectId}`, createActionId, {
    projectId,
    title: "越权任务",
  });
  await adminPage.reload();
  const html = await adminPage.content();
  check("组员重放 createTaskAction 被拒", !html.includes("越权任务"), `status=${status}`);
  // 小张重放改状态 action
  const statusActionId = await adminPage.evaluate(() => {
    const f = [...document.querySelectorAll("form")].find((x) => x.querySelector('select[name="status"]'));
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  await replayAction(m1Page, `/projects/${projectId}`, statusActionId, { taskId, status: "done" });
  await adminPage.reload();
  const stillTodo = await adminPage.evaluate(
    () => document.querySelector('select[name="status"]')?.value
  );
  check("组员重放 updateTaskStatusAction 被拒", stillTodo === "todo", `status=${stillTodo}`);
}

console.log("=== 7. 通知中心（V5：截止提醒独立页面）===");
for (const [p, who] of [[m1Page, "小张"], [m2Page, "小李"]]) {
  await p.goto(BASE + "/notifications");
  const html = norm(await p.content());
  check(`${who} 通知中心有任务截止提醒`, html.includes("写测试报告") && html.includes("截止提醒"));
}

console.log("=== 8. 文件库：上传 / 下载 / 越权删除 / 本人删除 ===");
{
  await m1Page.goto(BASE + `/projects/${projectId}/files`);
  await m1Page.locator('input[name="file"]').setInputFiles({
    name: "测试交付.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("这是 e2e 测试交付内容"),
  });
  await m1Page.locator('form:has(input[name="file"]) select[name="taskId"]').selectOption(taskId);
  await Promise.all([
    m1Page.waitForURL(`**/projects/${projectId}/files`),
    m1Page.locator('button[type="submit"]:has-text("上传文件")').click(),
  ]);
  await m1Page.reload();
  const m1html = await m1Page.content();
  check("小张上传成功且看到文件", m1html.includes("测试交付.txt"));
  fileId = m1html.match(/\/api\/files\/([a-f0-9-]+)/)?.[1];
  check("拿到 fileId", !!fileId);
  check("小张(上传者)有删除按钮", m1html.includes('name="fileId"'));
}
{
  await m2Page.goto(BASE + `/projects/${projectId}/files`);
  const html = await m2Page.content();
  check("小李也看得到文件（全员文件库）", html.includes("测试交付.txt"));
  check("小李无删除按钮（非上传者）", !html.includes('name="fileId"'));
}
{
  const res = await m1Ctx.request.get(`${BASE}/api/files/${fileId}`);
  const body = await res.text();
  check("成员可下载文件", res.status() === 200 && body.includes("e2e 测试交付"), `status=${res.status()}`);
  const anon = await anonCtx.request.get(`${BASE}/api/files/${fileId}`);
  check("未登录下载被拒(401)", anon.status() === 401, `status=${anon.status()}`);
}
{
  // 小李重放删除文件 action → 被拒
  await adminPage.goto(BASE + `/projects/${projectId}/files`);
  const delActionId = await adminPage.evaluate(() => {
    const f = [...document.querySelectorAll("form")].find((x) => x.querySelector('input[name="fileId"]'));
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  const status = await replayAction(m2Page, `/projects/${projectId}`, delActionId, { fileId });
  await m1Page.reload();
  check("小李重放 deleteFileAction 被拒", (await m1Page.content()).includes("测试交付.txt"), `status=${status}`);
  // 小张删除自己的文件（V5：弹确认框，接受后删除）
  m1Page.once("dialog", (d) => d.accept());
  await m1Page.locator('form:has(input[name="fileId"]) button').click();
  await m1Page.waitForURL(`**/projects/${projectId}/files`);
  await m1Page.reload();
  check("小张删除自己的文件", !(await m1Page.content()).includes("测试交付.txt"));
}

console.log("=== 8.5 个人文件库（V5：汇总页 + 批量上传 + 自动改名 + 筛选 + 删除确认）===");
let m1UserId;
{
  await m1Page.goto(BASE + "/files");
  let html = norm(await m1Page.content());
  check("个人文件库页有上传表单与筛选", html.includes("选择上传到的项目") && html.includes("搜索文件名"));
  // 批量上传两个同名文件（同批互相也改名）
  await m1Page.locator('form:has(input[name="file"]) select[name="projectId"]').selectOption(projectId);
  await m1Page.locator('input[name="file"]').setInputFiles([
    { name: "周报.docx", mimeType: "application/octet-stream", buffer: Buffer.from("周报内容") },
    { name: "周报.docx", mimeType: "application/octet-stream", buffer: Buffer.from("周报内容2") },
  ]);
  await Promise.all([
    m1Page.waitForURL("**/files?ok=*"),
    m1Page.locator('button[type="submit"]:has-text("上传文件")').click(),
  ]);
  await m1Page.reload();
  html = norm(await m1Page.content());
  check("批量上传 2 个同名文件自动改名", html.includes("周报.docx") && html.includes("周报(1).docx"));
  check("个人页按团队分组显示", html.includes("测试队"));
  check("文件行带项目名标签", html.includes("测试项目"));
  m1UserId = html.match(/\/files\?uploaderId=([a-f0-9-]+)/)?.[1];
  check("拿到小张 userId", !!m1UserId);
  // 筛选：只看小张上传的
  await m1Page.goto(`${BASE}/files?uploaderId=${m1UserId}`);
  html = norm(await m1Page.content());
  check("按上传人筛选只显示小张文件", html.includes("周报(1).docx") && html.includes("周报.docx"));
  // 删除确认：取消 → 文件还在
  m1Page.once("dialog", (d) => d.dismiss());
  await m1Page.locator('li:has-text("周报(1).docx") button:has-text("删除")').first().click();
  await m1Page.waitForTimeout(300);
  check("取消删除弹窗文件还在", norm(await m1Page.content()).includes("周报(1).docx"));
  // 确认 → 删除且留在 /files
  m1Page.once("dialog", (d) => d.accept());
  await m1Page.locator('li:has-text("周报(1).docx") button:has-text("删除")').first().click();
  await m1Page.waitForURL("**/files?ok=*");
  await m1Page.reload();
  html = norm(await m1Page.content());
  // 只匹配下载链接锚点内的文件名，避免命中"已删除「周报(1).docx」"提示条的子串
  check("确认后删除成功且周报.docx 保留", !html.includes('">周报(1).docx<') && html.includes('">周报.docx<'));
}
{
  // 小李在个人文件库也能看到小张传的文件（跨用户共享）
  await m2Page.goto(BASE + "/files");
  const html = norm(await m2Page.content());
  check("小李个人文件库看到小张的文件", html.includes("周报.docx"));
}

console.log("=== 9. 聊天室 + @提及 + 已读未读（V5）===");
{
  await m1Page.goto(BASE + `/teams/${teamId}/discussion`);
  // V4：输入 @ 弹出成员下拉，点选后自动插入 @名字（也支持搜索过滤）
  const ta = m1Page.locator('textarea[name="content"]');
  await ta.fill("@");
  await m1Page.locator('ul li button', { hasText: "组长" }).first().click();
  check("输入 @ 弹出成员下拉且点选插入 @名字", (await ta.inputValue()).includes("@组长 "));
  await ta.fill("@张");
  const droplist = m1Page.locator("ul li button");
  const dropNames = await droplist.allTextContents();
  check("输入关键字过滤成员（@张 只剩小张）", dropNames.length === 1 && dropNames[0].includes("小张"));
  await m1Page.keyboard.press("Escape");
  await ta.fill("@组长 请查收文件");
  await m1Page.keyboard.press("Escape"); // 关闭 @ 下拉，避免遮挡发送按钮
  await Promise.all([
    m1Page.waitForURL(`**/teams/${teamId}/discussion`),
    m1Page.locator('button[type="submit"]:has-text("发送")').click(),
  ]);
  await m1Page.reload();
  const m1html = norm(await m1Page.content());
  check(
    "小张发言成功且 @ 高亮",
    m1html.includes("请查收文件") && /bg-blue-100[^>]*>@组长</.test(m1html)
  );
  check("聊天室页有实时推送说明（V8）", m1html.includes("服务端推送"));
}
{
  // 组长视角：未读 = 提及 1 + 截止提醒 1 + 团队消息 1 = 3（铃铛红点），团队名旁红点 1
  await adminPage.goto(BASE + "/teams");
  const html = norm(await adminPage.content());
  check("铃铛红点显示未读总数 3", /bg-red-500[^>]*>\s*3\s*</.test(html));
  check("团队名旁有未读消息红点（1）", /bg-red-500[^>]*>\s*1\s*</.test(html));
}
{
  // 组长进通知中心：@提及 + 截止提醒 + 团队未读入口；进入即标记已读
  await adminPage.goto(BASE + "/notifications");
  let html = norm(await adminPage.content());
  check("通知中心展示 @ 提及内容", html.includes("请查收文件"));
  check("通知中心有截止提醒", html.includes("写测试报告"));
  check("通知中心有团队未读消息入口", html.includes("未读消息"));
  // 等客户端"进入即已读"落库后重新加载 → 未读徽章消失
  await adminPage.waitForTimeout(800);
  await adminPage.reload();
  html = norm(await adminPage.content());
  check("进入通知页后未读徽章消失", !/bg-red-500[^>]*>\s*1 条未读\s*</.test(html));
}
{
  await m2Page.goto(BASE + "/notifications");
  check("小李通知页无 @ 提及", norm(await m2Page.content()).includes("还没有人 @ 你"));
}
{
  // V3：被 @ 的人在个人工作台能看到消息入口
  await adminPage.goto(BASE + "/dashboard");
  const html = norm(await adminPage.content());
  check("工作台显示最近 @ 我的消息", html.includes("最近 @ 我") && html.includes("请查收文件"));
}
{
  // 组长进入聊天室 = 标记该团队消息已读 → 侧边栏红点消失
  await adminPage.goto(BASE + `/teams/${teamId}/discussion`);
  await adminPage.waitForTimeout(800); // 等 MarkTeamRead 的 server action 落库
  await adminPage.goto(BASE + "/teams");
  check("进入聊天室后团队未读清零（红点消失）", !/bg-red-500/.test(norm(await adminPage.content())));
}

console.log("=== 10. 管理员改状态 → 组员只读视角同步 ===");
{
  await adminPage.goto(BASE + `/projects/${projectId}`);
  await adminPage.locator('select[name="status"]').first().selectOption("done");
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    adminPage.locator('button[type="submit"]:has-text("更新")').click(),
  ]);
  await m1Page.goto(BASE + `/projects/${projectId}`);
  const html = norm(await m1Page.content());
  check("小张看到已完成徽章", html.includes("已完成"));
  await m1Page.goto(BASE + `/projects/${projectId}/progress`);
  const progressHtml = norm(await m1Page.content());
  check("小张页进度 100%", progressHtml.includes("100%"));
  const fiftyCount = (progressHtml.match(/50%/g) ?? []).length;
  check("贡献度各 50%（双负责人平分）", fiftyCount >= 2, `count=${fiftyCount}`);
}

console.log("=== 11. 未分配任务过滤（组员只看自己的任务）===");
{
  // 管理员创建第二个任务，只分配给小李
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const createForm = adminPage.locator('form:has(input[name="projectId"])');
  await createForm.locator('input[name="title"]').fill("小李专属任务");
  await createForm.getByLabel("小李").check();
  await createForm.locator('select[name="difficulty"]').selectOption("1");
  await createForm.locator('select[name="urgency"]').selectOption("1");
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    createForm.locator('button[type="submit"]:has-text("添加任务")').click(),
  ]);
  await m1Page.goto(BASE + `/projects/${projectId}`);
  const m1html = norm(await m1Page.content());
  check("小张看不到小李专属任务", !m1html.includes("小李专属任务"));
  await m2Page.goto(BASE + `/projects/${projectId}`);
  const m2html = norm(await m2Page.content());
  check("小李看得到自己的专属任务", m2html.includes("小李专属任务"));
  // V3：个人工作台/我的任务页同样遵守任务过滤
  await m1Page.goto(BASE + "/my-tasks");
  check("小张我的任务页无小李专属任务", !norm(await m1Page.content()).includes("小李专属任务"));
  await m2Page.goto(BASE + "/my-tasks");
  check("小李我的任务页有自己的专属任务", norm(await m2Page.content()).includes("小李专属任务"));
}

console.log("=== 12. 任务依赖 + 解锁通知 + 环检测（V7）===");
let taskCId, taskDId;
/** 按标题精确定位任务卡片（标题 p 唯一匹配，避免命中前置徽章/表单里的同名文本） */
function taskCard(page, title) {
  return page
    .locator("div.rounded-xl.border.bg-white")
    .filter({ has: page.locator("p.text-sm.font-medium", { hasText: title }) });
}
{
  // 创建前置任务 C（负责人：小张）
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const createForm = adminPage.locator('form:has(input[name="projectId"])');
  await createForm.locator('input[name="title"]').fill("任务C-前置");
  await createForm.getByLabel("小张", { exact: true }).check();
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    createForm.locator('button[type="submit"]:has-text("添加任务")').click(),
  ]);
  await adminPage.reload();
  check("前置任务 C 已创建", norm(await adminPage.content()).includes("任务C-前置"));
  taskCId = await taskCard(adminPage, "任务C-前置").locator('input[name="taskId"]').first().inputValue();
  check("拿到任务 C ID", !!taskCId);
}
{
  // 创建后继任务 D（负责人：小李，前置：C）
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const createForm = adminPage.locator('form:has(input[name="projectId"])');
  await createForm.locator('input[name="title"]').fill("任务D-后继");
  await createForm.getByLabel("小李", { exact: true }).check();
  await createForm
    .locator('fieldset:has(legend:text("前置任务")) label:has-text("任务C-前置") input[type="checkbox"]')
    .check();
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    createForm.locator('button[type="submit"]:has-text("添加任务")').click(),
  ]);
  await adminPage.reload();
  const html = norm(await adminPage.content());
  check("D 卡片显示前置徽章与阻塞标记", html.includes("⏳前置：任务C-前置") && html.includes("等待前置完成"));
  taskDId = await taskCard(adminPage, "任务D-后继").locator('input[name="taskId"]').first().inputValue();
  check("拿到任务 D ID", !!taskDId);
  const doneDisabled = await taskCard(adminPage, "任务D-后继")
    .locator('select[name="status"] option[value="done"]')
    .isDisabled();
  check("被阻塞任务的已完成选项已禁用（UI 拦截）", doneDisabled);
}
{
  // 绕过 UI 强制提交"已完成" → 服务端拦截并提示，状态不变
  const dCard = taskCard(adminPage, "任务D-后继");
  await dCard.locator('select[name="status"]').evaluate((sel) => {
    sel.querySelector('option[value="done"]').disabled = false;
    sel.value = "done";
  });
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}?error=*`),
    dCard.locator('button[type="submit"]:has-text("更新")').click(),
  ]);
  check("服务端拒绝被阻塞任务标记完成", norm(await adminPage.content()).includes("尚未完成"));
  await adminPage.reload();
  const stillTodo = await taskCard(adminPage, "任务D-后继").locator('select[name="status"]').inputValue();
  check("D 仍为待办状态", stillTodo === "todo");
}
{
  // 前置任务 C 完成 → D 解锁徽章变化 + 小李收到解锁通知
  const cCard = taskCard(adminPage, "任务C-前置");
  await cCard.locator('select[name="status"]').selectOption("done");
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    cCard.locator('button[type="submit"]:has-text("更新")').click(),
  ]);
  await adminPage.reload();
  const html = norm(await adminPage.content());
  check("C 完成后 D 阻塞标记消失", !html.includes("等待前置完成"));
  check("D 的前置徽章变为完成状态", html.includes("✓前置：任务C-前置"));
  // 小李铃铛红点：解锁 1 + 团队消息未读 1 = 2
  await m2Page.goto(BASE + "/teams");
  const bellHtml = norm(await m2Page.content());
  check("小李铃铛红点计入解锁通知（2）", /bg-red-500[^>]*>\s*2\s*</.test(bellHtml));
  await m2Page.goto(BASE + "/notifications");
  const m2html = norm(await m2Page.content());
  check("小李通知中心有任务解锁分区", m2html.includes("任务解锁") && m2html.includes("任务「任务D-后继」已解锁，可以开工了"));
  check("解锁通知带项目名", m2html.includes("测试项目"));
}
{
  // 组员视角看板：小李看到 D 的前置已完成徽章（依赖关系对负责人可见）
  await m2Page.goto(BASE + `/projects/${projectId}`);
  check("小李看板显示前置已完成徽章", norm(await m2Page.content()).includes("✓前置：任务C-前置"));
}
{
  // 前置全部完成后，管理员可以正常把 D 标记完成
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const dCard = taskCard(adminPage, "任务D-后继");
  await dCard.locator('select[name="status"]').selectOption("done");
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    dCard.locator('button[type="submit"]:has-text("更新")').click(),
  ]);
  await adminPage.reload();
  const dv = await taskCard(adminPage, "任务D-后继").locator('select[name="status"]').inputValue();
  check("前置完成后 D 可正常标记完成", dv === "done");
}
{
  // 环检测（UI 全流程）：创建 E（前置 D）→ 编辑 D 勾选 E 作前置 → 循环依赖被拒
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const createForm = adminPage.locator('form:has(input[name="projectId"])');
  await createForm.locator('input[name="title"]').fill("任务E-环测");
  await createForm.getByLabel("小李", { exact: true }).check();
  await createForm
    .locator('fieldset:has(legend:text("前置任务")) label:has-text("任务D-后继") input[type="checkbox"]')
    .check();
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    createForm.locator('button[type="submit"]:has-text("添加任务")').click(),
  ]);
  await adminPage.reload();
  check("任务 E 已创建且依赖 D", norm(await adminPage.content()).includes("任务E-环测"));
  const dCard = taskCard(adminPage, "任务D-后继");
  await dCard.locator('summary:has-text("编辑任务")').click();
  await dCard
    .locator('fieldset:has(legend:text("前置任务")) label:has-text("任务E-环测") input[type="checkbox"]')
    .check();
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}?error=*`),
    dCard.locator('button[type="submit"]:has-text("保存修改")').click(),
  ]);
  check("循环依赖保存被拒并提示", norm(await adminPage.content()).includes("循环依赖"));
  await adminPage.reload();
  const dCard2 = taskCard(adminPage, "任务D-后继");
  const cChecked = await dCard2
    .locator('fieldset:has(legend:text("前置任务")) label:has-text("任务C-前置") input[type="checkbox"]')
    .isChecked();
  const eChecked = await dCard2
    .locator('fieldset:has(legend:text("前置任务")) label:has-text("任务E-环测") input[type="checkbox"]')
    .isChecked();
  check("被拒后 D 的前置不变（仍依赖 C、未依赖 E）", cChecked && !eChecked);
}

console.log("=== 13. 讨论关联任务（V7）===");
{
  await m2Page.goto(BASE + `/teams/${teamId}/discussion`);
  const sel = m2Page.locator('select[name="taskId"]');
  const opts = await sel.locator("option").allTextContents();
  check("小李关联下拉包含自己负责的任务 D", opts.some((o) => o.includes("任务D-后继")));
  check("小李关联下拉不含小张的任务 C", !opts.some((o) => o.includes("任务C-前置")));
  const ta = m2Page.locator('textarea[name="content"]');
  await ta.fill("任务D 已交付，请查收");
  await sel.selectOption(taskDId);
  await Promise.all([
    m2Page.waitForURL(`**/teams/${teamId}/discussion`),
    m2Page.locator('button[type="submit"]:has-text("发送")').click(),
  ]);
  await m2Page.reload();
  const html = norm(await m2Page.content());
  check("消息显示 #任务名 徽章并链接到项目页", html.includes("#任务D-后继") && html.includes(`href="/projects/${projectId}"`));
}
{
  // 任务卡片合并讨论流：管理员在 D 卡片看到这条关联聊天消息
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const cardText = norm(await taskCard(adminPage, "任务D-后继").textContent());
  check("任务卡片讨论区汇总关联聊天消息", cardText.includes("已交付，请查收") && cardText.includes("团队聊天室"));
}
{
  // 越权重放：小张（非 D 负责人）关联任务 D → 服务端拒绝
  await m1Page.goto(BASE + `/teams/${teamId}/discussion`);
  const postActionId = await m1Page.evaluate(() => {
    const f = document.querySelector('form:has(textarea[name="content"])');
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  const st = await replayAction(m1Page, `/teams/${teamId}/discussion`, postActionId, {
    teamId,
    content: "越权关联消息",
    taskId: taskDId,
  });
  await adminPage.goto(BASE + `/teams/${teamId}/discussion`);
  check("小张越权关联他人任务被拒", !(await adminPage.content()).includes("越权关联消息"), `status=${st}`);
}

console.log("=== 14. 聊天室升级（V8：时间分组 + 已读回执 + SSE 实时推送 + 撤回 + 历史分页）===");
const marker = `实时推送测试-${Date.now().toString().slice(-6)}`;
{
  // ⑤ 时间分组 + ③ 已读回执 + ⑥ 历史分页（消息不足一页）：小李进聊天室
  await m2Page.goto(BASE + `/teams/${teamId}/discussion`);
  await m2Page.waitForTimeout(800); // 等 MarkTeamRead 落库
  const html0 = norm(await m2Page.content());
  check("消息按时间分组显示「今天」分割线", html0.includes("今天"));
  check("消息带已读回执「已读 n 人」", /已读 \d+ 人/.test(html0));
  check("消息不足一页时显示「没有更早的消息了」", html0.includes("没有更早的消息了"));
}
{
  // ② SSE 实时推送：小李停在讨论页不动，小张发新消息 → 小李页面 5 秒内自动出现
  //（先 reload 重置 15 秒兜底轮询计时，5 秒内的出现只能来自 SSE 推送）
  await m2Page.reload();
  await m2Page.waitForTimeout(500); // 等 EventSource 建立连接并取基线
  await m1Page.goto(BASE + `/teams/${teamId}/discussion`);
  await m1Page.locator('textarea[name="content"]').fill(marker);
  await Promise.all([
    m1Page.waitForURL(`**/teams/${teamId}/discussion`),
    m1Page.locator('button[type="submit"]:has-text("发送")').click(),
  ]);
  let pushed = false;
  try {
    await m2Page.waitForSelector(`text=${marker}`, { timeout: 5000 });
    pushed = true;
  } catch {
    pushed = false;
  }
  check("SSE 实时推送：新消息 5 秒内自动出现（无需手动刷新）", pushed);
}
{
  // ④ 撤回：小张撤回刚发的消息 → 显示「此消息已撤回」；别人的消息没有撤回按钮
  await m1Page.reload();
  const myRow = m1Page.locator("div.flex.gap-3").filter({ hasText: marker });
  await myRow.locator('button:has-text("撤回")').click();
  // 撤回后 redirect 回同一 URL，waitForURL 会立即命中；轮询等待导航完成。
  // 注意用 innerText（可见文本）断言：消息原文仍存在于页面 RSC 飞行数据 <script> 中，
  // 只有渲染结果才是「此消息已撤回」占位。
  let bodyText = "";
  for (let i = 0; i < 10; i++) {
    bodyText = await m1Page.locator("body").innerText();
    if (bodyText.includes("此消息已撤回")) break;
    await m1Page.waitForTimeout(500);
  }
  check("撤回后显示「此消息已撤回」且原文消失", bodyText.includes("此消息已撤回") && !bodyText.includes(marker),
    `withdrawn=${bodyText.includes("此消息已撤回")} marker=${bodyText.includes(marker)}`);
  const otherRow = m1Page.locator("div.flex.gap-3").filter({ hasText: "任务D 已交付，请查收" });
  check("别人的消息没有撤回按钮", (await otherRow.locator('button:has-text("撤回")').count()) === 0);
}
{
  // ④ 撤回连带：撤回带 @提及 的消息 → 被@者的通知中心同步消失
  const marker2 = `撤回提及测试-${Date.now().toString().slice(-6)}`;
  await m1Page.goto(BASE + `/teams/${teamId}/discussion`);
  await m1Page.locator('textarea[name="content"]').fill(`@组长 ${marker2}`);
  await m1Page.keyboard.press("Escape");
  await Promise.all([
    m1Page.waitForURL(`**/teams/${teamId}/discussion`),
    m1Page.locator('button[type="submit"]:has-text("发送")').click(),
  ]);
  await adminPage.goto(BASE + "/notifications");
  check("撤回前组长通知中心有该 @ 提及", norm(await adminPage.content()).includes(marker2));
  const row2 = m1Page.locator("div.flex.gap-3").filter({ hasText: marker2 });
  await row2.locator('button:has-text("撤回")').click();
  await m1Page.waitForTimeout(800); // 同上：等撤回落库
  await adminPage.goto(BASE + "/notifications");
  check("撤回后 @ 提及从通知中心消失", !norm(await adminPage.content()).includes(marker2));
}

console.log("=== 15. V10 任务提交流转（开始任务/提交审核/补充提交/通过/打回/可回溯/越权重放）===");
let taskEId, taskFId, taskGId;
{
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const createForm = adminPage.locator('form:has(input[name="projectId"])');
  await createForm.locator('input[name="title"]').fill("任务E-提交流转");
  await createForm.getByLabel("小张", { exact: true }).check();
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    createForm.locator('button[type="submit"]:has-text("添加任务")').click(),
  ]);
  await adminPage.waitForTimeout(300);
  await adminPage.goto(BASE + `/projects/${projectId}`);
  taskEId = await taskCard(adminPage, "任务E-提交流转").locator('input[name="taskId"]').first().inputValue();
  await createForm.locator('input[name="title"]').fill("任务F-提交流转");
  await createForm.getByLabel("小李", { exact: true }).check();
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    createForm.locator('button[type="submit"]:has-text("添加任务")').click(),
  ]);
  await adminPage.waitForTimeout(300);
  await adminPage.goto(BASE + `/projects/${projectId}`);
  taskFId = await taskCard(adminPage, "任务F-提交流转").locator('input[name="taskId"]').first().inputValue();
  await createForm.locator('input[name="title"]').fill("任务G-提交流转");
  await createForm.getByLabel("小李", { exact: true }).check();
  await Promise.all([
    adminPage.waitForURL(`**/projects/${projectId}`),
    createForm.locator('button[type="submit"]:has-text("添加任务")').click(),
  ]);
  await adminPage.waitForTimeout(300);
  await adminPage.goto(BASE + `/projects/${projectId}`);
  taskGId = await taskCard(adminPage, "任务G-提交流转").locator('input[name="taskId"]').first().inputValue();
  check("任务 E/F/G 已创建", !!taskEId && !!taskFId && !!taskGId);
}
{
  // 组员开始任务（待办 → 进行中，新权限）
  await m1Page.goto(BASE + `/projects/${projectId}`);
  const eCard = taskCard(m1Page, "任务E-提交流转");
  check("小张的待办卡有「开始任务」按钮", (await eCard.locator('button:has-text("开始任务")').count()) === 1);
  await eCard.locator('button:has-text("开始任务")').click();
  let eText = "";
  for (let i = 0; i < 10; i++) {
    eText = await taskCard(m1Page, "任务E-提交流转").innerText();
    if (eText.includes("提交审核")) break;
    await m1Page.waitForTimeout(400);
  }
  check("开始任务后卡片出现提交审核表单（进入进行中）", eText.includes("提交审核") && !eText.includes("开始任务"), eText.slice(0, 200));
}
{
  // 提交第一版（必须带文件）：进入待审核 + 提交记录第 1 轮
  const eCard = taskCard(m1Page, "任务E-提交流转");
  await eCard.locator('input[name="file"]').setInputFiles({ name: "e2e交付v1.txt", mimeType: "text/plain", buffer: Buffer.from("e2e 提交流转第一版") });
  await eCard.locator('input[name="note"]').fill("第一版交付");
  await eCard.locator('button:has-text("提交审核")').click();
  let eText = "";
  for (let i = 0; i < 15; i++) {
    eText = await taskCard(m1Page, "任务E-提交流转").innerText();
    if (eText.includes("第 1 次提交")) break;
    await m1Page.waitForTimeout(500);
  }
  check(
    "提交后进入待审核：可补充提交 + 第 1 轮记录带文件",
    eText.includes("补充提交") && eText.includes("第 1 次提交") && eText.includes("e2e交付v1.txt"),
    eText.slice(0, 300)
  );
}
{
  // 管理员视角：待审核列 + 通过/打回表单 + 通知中心提醒
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const reviewColText = await adminPage.locator("div.grid > div").nth(2).innerText();
  check("管理员看板第 3 列是待审核且包含任务E", reviewColText.includes("待审核") && reviewColText.includes("任务E-提交流转"), reviewColText.slice(0, 100));
  const eCard = taskCard(adminPage, "任务E-提交流转");
  check(
    "待审核卡片有通过/打回表单",
    (await eCard.locator('button:has-text("通过（任务完成）")').count()) === 1 &&
      (await eCard.locator('button:has-text("打回（回到进行中）")').count()) === 1
  );
  await adminPage.goto(BASE + "/notifications");
  const notifHtml = norm(await adminPage.content());
  check(
    "管理员通知中心有提交待审核提醒",
    notifHtml.includes("提交与审核") && notifHtml.includes("任务E-提交流转") && notifHtml.includes("有新的提交待审核"),
    notifHtml.includes("提交与审核")
  );
}
{
  // 待审核期间补充提交：第 2 轮生成，第 1 轮标记被取代（可回溯）
  const eCard = taskCard(m1Page, "任务E-提交流转");
  await eCard.locator('input[name="file"]').setInputFiles({ name: "e2e交付v2.txt", mimeType: "text/plain", buffer: Buffer.from("e2e 提交流转第二版") });
  await eCard.locator('input[name="note"]').fill("第二版补充");
  await eCard.locator('button:has-text("补充提交")').click();
  let eText = "";
  for (let i = 0; i < 15; i++) {
    eText = await taskCard(m1Page, "任务E-提交流转").innerText();
    if (eText.includes("第 2 次提交")) break;
    await m1Page.waitForTimeout(500);
  }
  check(
    "补充提交生成第 2 轮且第 1 轮显示已被新版本取代",
    eText.includes("第 2 次提交") && eText.includes("第 1 次提交") && eText.includes("已被新版本取代"),
    eText.slice(0, 300)
  );
}
{
  // 管理员通过 → 任务完成；组员收到通过通知
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const eCard = taskCard(adminPage, "任务E-提交流转");
  await eCard.locator('form:has(input[name="decision"][value="approve"]) input[name="reviewNote"]').fill("验收通过");
  await eCard.locator('form:has(input[name="decision"][value="approve"]) button[type="submit"]').click();
  let doneCol = "";
  for (let i = 0; i < 10; i++) {
    doneCol = await adminPage.locator("div.grid > div").nth(3).innerText();
    if (doneCol.includes("任务E-提交流转")) break;
    await adminPage.waitForTimeout(400);
  }
  check("通过后任务E进入已完成列", doneCol.includes("已完成") && doneCol.includes("任务E-提交流转"), doneCol.slice(0, 100));
  await m1Page.goto(BASE + `/projects/${projectId}`);
  // 任务已完成时提交记录折叠，先点开 summary 再断言
  await taskCard(m1Page, "任务E-提交流转").locator("summary").click();
  const eText = await taskCard(m1Page, "任务E-提交流转").innerText();
  check("组员卡片显示已完成 + 审核意见", eText.includes("已完成") && eText.includes("已通过") && eText.includes("验收通过"), eText.slice(0, 300));
  await m1Page.goto(BASE + "/notifications");
  const notifHtml = norm(await m1Page.content());
  check("组员通知中心收到通过提醒", notifHtml.includes("任务E-提交流转") && notifHtml.includes("的提交已通过"));
}
{
  // 打回路径：小李提交任务F → 组员越权重放审核被拒 → 管理员打回（附原因）→ 组员可重新提交
  await m2Page.goto(BASE + `/projects/${projectId}`);
  await taskCard(m2Page, "任务F-提交流转").locator('button:has-text("开始任务")').click();
  let fText = "";
  for (let i = 0; i < 10; i++) {
    fText = await taskCard(m2Page, "任务F-提交流转").innerText();
    if (fText.includes("提交审核")) break;
    await m2Page.waitForTimeout(400);
  }
  await taskCard(m2Page, "任务F-提交流转").locator('input[name="file"]').setInputFiles({ name: "e2e交付f.txt", mimeType: "text/plain", buffer: Buffer.from("e2e 提交流转 F") });
  await taskCard(m2Page, "任务F-提交流转").locator('button:has-text("提交审核")').click();
  for (let i = 0; i < 15; i++) {
    fText = await taskCard(m2Page, "任务F-提交流转").innerText();
    if (fText.includes("第 1 次提交")) break;
    await m2Page.waitForTimeout(500);
  }

  await adminPage.goto(BASE + `/projects/${projectId}`);
  const reviewActionId = await adminPage.evaluate(() => {
    const f = [...document.querySelectorAll("form")].find((x) => x.querySelector('input[name="decision"][value="approve"]'));
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  await replayAction(m1Page, `/projects/${projectId}`, reviewActionId, { taskId: taskFId, decision: "approve" });
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const stillReview = (await taskCard(adminPage, "任务F-提交流转").locator('button:has-text("通过（任务完成）")').count()) === 1;
  check("组员重放 reviewSubmissionAction 被拒（F 仍在待审核）", stillReview);

  await taskCard(adminPage, "任务F-提交流转").locator('form:has(input[name="decision"][value="reject"]) input[name="reviewNote"]').fill("数据不全，请补充");
  await taskCard(adminPage, "任务F-提交流转").locator('form:has(input[name="decision"][value="reject"]) button[type="submit"]').click();
  // 打回后任务回到进行中：管理员卡片恢复状态选择器（带「更新」按钮）
  for (let i = 0; i < 10; i++) {
    fText = await taskCard(adminPage, "任务F-提交流转").innerText();
    if (fText.includes("更新")) break;
    await adminPage.waitForTimeout(400);
  }
  await m2Page.goto(BASE + `/projects/${projectId}`);
  // 任务回到进行中时提交记录折叠，先点开 summary 再断言
  await taskCard(m2Page, "任务F-提交流转").locator("summary").click();
  fText = await taskCard(m2Page, "任务F-提交流转").innerText();
  check(
    "打回后组员可重新提交且看到打回原因（可回溯）",
    fText.includes("提交审核") && fText.includes("已打回") && fText.includes("数据不全，请补充"),
    fText.slice(0, 300)
  );
  await m2Page.goto(BASE + "/notifications");
  const notifHtml = norm(await m2Page.content());
  check("组员通知中心收到打回提醒", notifHtml.includes("任务F-提交流转") && notifHtml.includes("的提交被打回"));
}
{
  // 越权重放：小李提交小张的任务（E）被拒；小张开始小李的任务（G）被拒
  const submitActionId = await m2Page.evaluate(() => {
    const f = [...document.querySelectorAll("form")].find((x) => x.querySelector('input[name="note"]') && !x.querySelector('input[name="decision"]'));
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  await replayAction(m2Page, `/projects/${projectId}`, submitActionId, { taskId: taskEId });
  await adminPage.goto(BASE + `/projects/${projectId}`);
  const eCardText = await taskCard(adminPage, "任务E-提交流转").innerText();
  check("组员重放 submitTaskAction 提交他人任务被拒（E 仍为 2 轮已完成）", eCardText.includes("提交记录（2 轮") && eCardText.includes("已完成"), eCardText.slice(0, 200));

  await m2Page.goto(BASE + `/projects/${projectId}`);
  const startActionId = await m2Page.evaluate(() => {
    const forms = [...document.querySelectorAll("form")];
    const f = forms.find((x) => x.querySelector("button")?.textContent?.includes("开始任务"));
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  await replayAction(m1Page, `/projects/${projectId}`, startActionId, { taskId: taskGId });
  await m2Page.reload();
  const gText = await taskCard(m2Page, "任务G-提交流转").innerText();
  check("组员重放 startTaskAction 开始他人任务被拒（G 仍为待办）", gText.includes("开始任务"), gText.slice(0, 200));
}
{
  // 文件库：提交的文件带「第 N 轮提交」徽章
  await adminPage.goto(BASE + `/projects/${projectId}/files`);
  const filesHtml = norm(await adminPage.content());
  check(
    "文件库显示提交轮次徽章与提交文件",
    filesHtml.includes("第 1 轮提交") && filesHtml.includes("第 2 轮提交") && filesHtml.includes("e2e交付v1.txt") && filesHtml.includes("e2e交付v2.txt")
  );
}

console.log("=== 16. V11 组织管理（入队审批/拒绝重申请/改名/退队审批/解散 + 越权重放）===");
{
  // 第四个账号王五
  const w5Ctx = await browser.newContext();
  const w5Page = await register(w5Ctx, "王五", "wang5@test.com");
  await adminPage.goto(BASE + `/teams/${teamId}`);
  const invite = await adminPage.evaluate(() =>
    document.querySelector("p.font-mono")?.textContent?.trim()
  );

  // 王五申请入队 → 组员越权重放审批被拒 → 管理员拒绝 → 重新申请 → 通过
  await w5Page.goto(BASE + "/teams");
  await w5Page.locator('input[name="inviteCode"]').fill(invite);
  await Promise.all([
    w5Page.waitForURL(/\/teams\?ok=/),
    w5Page.locator('button[type="submit"]:has-text("提交入队申请")').click(),
  ]);
  check("王五提交入队申请", norm(await w5Page.content()).includes("等待管理员审核"));

  await adminPage.goto(BASE + `/teams/${teamId}/members`);
  const reviewActionId = await adminPage.evaluate(() => {
    const f = [...document.querySelectorAll("form")].find((x) => x.querySelector('input[name="decision"][value="approve"]'));
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  const w5RequestId = await adminPage.evaluate(() => {
    const f = [...document.querySelectorAll("form")].find((x) => x.querySelector('input[name="decision"][value="approve"]'));
    return f?.querySelector('input[name="requestId"]')?.value;
  });
  await replayAction(m1Page, `/teams/${teamId}/members`, reviewActionId, { requestId: w5RequestId, decision: "approve" });
  await adminPage.goto(BASE + `/teams/${teamId}/members`);
  check("组员重放 reviewRequestAction 被拒（申请仍待审核）", (await adminPage.locator('button:has-text("通过")').count()) === 1);

  await adminPage.locator('button:has-text("拒绝")').first().click();
  await adminPage.waitForTimeout(500);
  await w5Page.goto(BASE + "/teams");
  check("王五看到申请被拒绝", norm(await w5Page.content()).includes("已拒绝"));
  await w5Page.locator('input[name="inviteCode"]').fill(invite);
  await Promise.all([
    w5Page.waitForURL(/\/teams\?ok=/),
    w5Page.locator('button[type="submit"]:has-text("提交入队申请")').click(),
  ]);
  await adminPage.goto(BASE + `/teams/${teamId}/members`);
  await adminPage.locator('button:has-text("通过")').first().click();
  await adminPage.waitForTimeout(500);
  await w5Page.goto(BASE + `/teams/${teamId}`);
  check("被拒后重新申请并通过可入队", w5Page.url().includes(teamId));
  check("成员列表 4 人", norm(await adminPage.content()).includes("团队成员（4）"));

  // 管理员改名
  await adminPage.locator('input[name="name"]').fill("测试队-改版");
  await adminPage.locator('button[type="submit"]:has-text("保存名称")').click();
  let renamedHtml = "";
  for (let i = 0; i < 10; i++) {
    renamedHtml = norm(await adminPage.content());
    if (renamedHtml.includes("团队已改名为")) break;
    await adminPage.waitForTimeout(400);
  }
  check("团队改名成功", renamedHtml.includes("团队已改名为「测试队-改版」"), renamedHtml.slice(0, 120));
  await m1Page.goto(BASE + `/teams/${teamId}`);
  check("成员端显示新团队名", norm(await m1Page.content()).includes("测试队-改版"));

  // 越权重放：改名 / 解散
  await adminPage.goto(BASE + `/teams/${teamId}/members`);
  const renameActionId = await adminPage.evaluate(() => {
    const f = [...document.querySelectorAll("form")].find((x) => x.querySelector('input[name="name"]'));
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  const disbandActionId = await adminPage.evaluate(() => {
    const forms = [...document.querySelectorAll("form")];
    const f = forms.find((x) => x.querySelector("button")?.textContent?.includes("确认解散"));
    return f?.querySelector('input[name^="$ACTION"]')?.name.replace("$ACTION_ID_", "");
  });
  await replayAction(m1Page, `/teams/${teamId}/members`, renameActionId, { teamId, name: "越权改名" });
  await replayAction(m1Page, `/teams/${teamId}/members`, disbandActionId, { teamId });
  await adminPage.goto(BASE + `/teams/${teamId}`);
  const adminHtml = norm(await adminPage.content());
  check("组员重放改名被拒（名称未变）", adminHtml.includes("测试队-改版") && !adminHtml.includes("越权改名"));
  check("组员重放解散被拒（团队还在）", adminPage.url().includes(teamId));

  // 退队审批：小李申请退出 → 管理员通过 → 失去访问权，任务变未指派，历史文件保留
  await m2Page.goto(BASE + `/teams/${teamId}/members`);
  check("组员看到申请退出按钮", (await m2Page.locator('button:has-text("申请退出团队")').count()) === 1);
  await m2Page.locator('button:has-text("申请退出团队")').click();
  await m2Page.waitForTimeout(600);
  check("组员页显示退出申请已提交", norm(await m2Page.content()).includes("已提交退出申请"));
  await adminPage.goto(BASE + `/teams/${teamId}/members`);
  const leaveReq = adminPage.locator('li:has-text("申请退出")');
  check("管理员看到退队申请", (await leaveReq.count()) === 1);
  await leaveReq.locator('button:has-text("通过")').click();
  await adminPage.waitForTimeout(600);
  await m2Page.goto(BASE + `/teams/${teamId}`);
  check("退队通过后小李访问团队页被挡", m2Page.url().endsWith("/teams"));
  await adminPage.goto(BASE + `/projects/${projectId}`);
  check("小李退队后其任务变未指派", (await taskCard(adminPage, "任务G-提交流转").innerText()).includes("未指派"));
  await adminPage.goto(BASE + `/projects/${projectId}/files`);
  check("退队成员的历史文件保留", norm(await adminPage.content()).includes("e2e交付f.txt"));

  // 唯一管理员不能申请退出（UI 不渲染按钮）
  await adminPage.goto(BASE + `/teams/${teamId}/members`);
  check("唯一管理员看不到申请退出按钮", (await adminPage.locator('button:has-text("申请退出团队")').count()) === 0);

  // 解散团队：确认后团队消失，直接访问被挡
  // 注意：断言用 body.innerText 而非 content()——旧页数据仍在 RSC 飞行数据 <script> 里（撤回断言同源坑）
  await adminPage.locator('summary:has-text("解散团队")').click();
  await adminPage.locator('button:has-text("确认解散团队")').click();
  let teamsText = "";
  for (let i = 0; i < 10; i++) {
    teamsText = await adminPage.locator("body").innerText();
    if (adminPage.url().includes("/teams") && !teamsText.includes("测试队-改版")) break;
    await adminPage.waitForTimeout(400);
  }
  check("解散后回到我的团队页", adminPage.url().includes("/teams"));
  check("解散后我的团队不含该团队", !teamsText.includes("测试队-改版"), teamsText.slice(0, 120));
  await m1Page.goto(BASE + `/teams/${teamId}`);
  check("解散后直接访问团队页被挡", m1Page.url().endsWith("/teams"));
}

await browser.close();
console.log(`\n结果：通过 ${passed} / ${passed + failed}`);
process.exit(failed > 0 ? 1 : 0);
