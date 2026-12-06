// V5 文件库演示：注册演示账号 → 建队建项目 → 批量上传（含同名文件）→ 展示个人文件库
import { chromium } from "playwright-core";

const BASE = "http://localhost:3001";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const browser = await chromium.launch({ executablePath: EDGE, headless: false });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();

// 1. 注册演示组长
await page.goto(BASE + "/register");
await page.getByPlaceholder(/称呼|昵称/).fill("演示组长");
await page.locator('input[type="email"]').fill("demo-leader@demo.local");
await page.locator('input[type="password"]').fill("demo123456");
await Promise.all([
  page.waitForURL("**/dashboard"),
  page.locator('button[type="submit"]').click(),
]);
console.log("1. 注册并落地工作台 ✓");

// 2. 建团队
await page.goto(BASE + "/teams/new");
await page.locator('input[name="name"]').fill("演示队");
await Promise.all([
  page.waitForURL(/\/teams\/[a-f0-9-]+$/),
  page.locator('button[type="submit"]:has-text("创建团队")').click(),
]);
console.log("2. 创建团队 ✓");

// 3. 建项目
await page.locator('input[name="name"]').fill("课程网站开发");
await Promise.all([
  page.waitForURL(/\/projects\/[a-f0-9-]+$/),
  page.locator('button[type="submit"]:has-text("创建项目")').click(),
]);
const projectId = page.url().split("/").pop();
console.log("3. 创建项目 ✓");

// 4. 个人文件库批量上传（两个同名 docx + 一个 pdf）
await page.goto(BASE + "/files");
await page.locator('form:has(input[name="file"]) select[name="projectId"]').selectOption(projectId);
await page.locator('input[name="file"]').setInputFiles([
  { name: "周报.docx", mimeType: "application/octet-stream", buffer: Buffer.from("第一周进度报告") },
  { name: "周报.docx", mimeType: "application/octet-stream", buffer: Buffer.from("第二周进度报告") },
  { name: "原型图.pdf", mimeType: "application/pdf", buffer: Buffer.from("PDF 原型内容") },
]);
await page.locator('button[type="submit"]:has-text("上传文件")').click();
await page.waitForURL("**/files?ok=*");
console.log("4. 批量上传 3 个文件（同名自动改名）✓");

// 5. 停留在干净的个人文件库页展示
await page.goto(BASE + "/files");
console.log("5. 个人文件库页已展示，窗口保持打开");
await new Promise(() => {});
