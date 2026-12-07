# 《你说的队 · 团队项目协作平台》测试组缺陷分析报告

> [!NOTE]
> **测试目标**：`C:\Users\Hasumi\Projects\agile-platform-team`（`team-collab` v0.1.0，Next.js 16 + React 19 + Node SQLite）
> **测试方法**：全量源码静态审计 + 独立隔离数据库副本（`repro.db`）HTTP 接口与运行时逻辑实测复现。全程未篡改被测源码及原数据库 `data/app.db`。

---

## 一、缺陷总览统计

本次共核实并归档 **24 项真实可复现缺陷**（已剔除纯外观主观建议及未复现推测），其中 **11 项**已同步通过隔离环境 HTTP 接口或 `node:sqlite` + `tsx` 运行时跑出实证输出：

| 级别 | 数量 | 核心覆盖域 |
| --- | --- | --- |
| **P0 致命（Critical）** | **1** | 同源存储型 XSS（SVG/伪造 MIME 内联执行管理员上下文脚本） |
| **P1 高危（High）** | **9** | 周报/文件/AI 角色越权泄露、离队后持续窃密及删团队文件、补充提交死锁、仅剩管理员自退致团队瘫痪、SSE 定时器泄漏/不重校验成员、原型链绕过头像白名单、撤回消息原文泄露 |
| **P2 中危（Medium）** | **10** | 多前置任务误发“已解锁”且后续静默丢通知、已完成任务依赖闭环绕过、`assigneeIds` 重复值 500 崩溃、日历非法日期 `NaN` 崩溃、`@提及` 前缀误触/同名丢人、多处统计双倍计数与 UTC+8 时区偏移 8 小时、“今日截止”死代码、`ChatFeed`/表单刷新丢失输入与边界消息、移动端无退出按钮 |
| **P3 低危（Low）** | **4** | 解散团队残留相册/头像孤儿文件、删项目遗留悬空消息引用、同秒消息游标漏消息、跨团队聊天接口错返 `401`、切号未废除旧 `sessions` Token |

---

## 二、P0 致命缺陷（Critical）

### BUG-01：允许上传 `.svg` 及轻信客户端 `file.type` 导致同源存储型 XSS
- **源码定位**：
  - [uploadFile.ts#L13-L18](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/uploadFile.ts#L13-L18)、[uploadFile.ts#L80](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/uploadFile.ts#L80)
  - [api/files/[fileId]/route.ts#L35-L48](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/app/api/files/%5BfileId%5D/route.ts#L35-L48)
  - [next.config.ts#L1-L16](file:///C:/Users/Hasumi/Projects/agile-platform-team/next.config.ts#L1-L16)
- **缺陷原因**：
  1. `ALLOWED_EXT` 白名单包含 `.svg`（及 `.html`），且入库时直接将客户端可控的 `file.type` 写入 `files.mime`。
  2. 下载接口 `/api/files/[fileId]` 只要判断 `mime.startsWith("image/")` 就使用 `Content-Disposition: inline` 在**应用同源域名下**直接渲染，且响应头缺失 `Content-Security-Policy`（如 `sandbox`）与 `X-Content-Type-Options: nosniff`。
- **实测证据与复现**：
  1. 实测调用 `GET /api/files/qa-seed-file-submission-4-1` 返回状态码 `200`，响应头中 `x-content-type-options` 与 `content-security-policy` 均实测为 `null`。
  2. 任意普通组员（`member1@local.test`）在项目文件库或任务提交中上传带 `<script>` 标签的 `.svg`（或上传 `.txt/.html` 并伪造请求头 `Content-Type: image/svg+xml`），管理员（`tester@local.test`）在看板任务卡或文件库点击附件链接 `/api/files/<fileId>` 时，脚本即在同源管理员登录态下直接执行（可调用团队解散、审核通过、成员审批等高危 Server Action）。
- **修复建议**：服务端依据白名单扩展名强制映射 `Content-Type`；仅对光栅图片（PNG/JPEG/WebP/GIF）启用 `inline`，SVG/HTML 等一律强制 `Content-Disposition: attachment`；响应头补充 `X-Content-Type-Options: nosniff` 与 `Content-Security-Policy: default-src 'none'; sandbox`。

---

## 三、P1 高危缺陷（High）

### BUG-02：项目周报（`/projects/[projectId]/report`）完全缺失管理员权限隔离，向普通组员泄露全队任务与隐藏星级点数
- **源码定位**：[report/page.tsx#L52-L58](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/app/(app)/projects/%5BprojectId%5D/report/page.tsx#L52-L58)、[weeklyReport.ts#L120-L202](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/weeklyReport.ts#L120-L202)
- **缺陷原因**：产品明确规定普通组员仅能查看自己负责的任务且不能看到“难度/紧急度星级及点数”（参见 `ProgressSection.tsx`、`ContributionSection.tsx`、`TaskCard.tsx`）；但周报页仅检查 `getMembership()` 是否成员，未判断 `role === "admin"`，直接将全项目任务、成员分工汇总、以及具体每条任务的 `weight`（点数）渲染给组员。
- **实测证据**：使用组员账号 `member1@local.test` 请求 `GET /projects/qa-seed-project-acceptance/report`，实测返回 `HTTP 200`，页面直接包含组员 B 的私有任务名称（`审核打回后修改交付物`、`补充提交第二轮`）及任务权重点数（`点`）。
- **修复建议**：周报页应按权限过滤（或限制仅管理员看全项目及点数，组员仅看个人脱敏视图）。

### BUG-03：`/my-tasks`、`/projects/[projectId]/progress`、文件库与奶包 AI 多处绕过角色/任务隔离与星级隐藏规则
- **源码定位**：
  - [my-tasks/page.tsx#L124-L134](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/app/(app)/my-tasks/page.tsx#L124-L134)
  - [progress/page.tsx#L40-L43](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/app/(app)/projects/%5BprojectId%5D/progress/page.tsx#L40-L43)、[BurndownSection.tsx#L56-L85](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/components/project/BurndownSection.tsx#L56-L85)、[ActivityHeatmapSection.tsx#L41-L49](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/components/project/ActivityHeatmapSection.tsx#L41-L49)
  - [queries.ts#L331-L362](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/queries.ts#L331-L362)、[queries.ts#L819-L860](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/queries.ts#L819-L860)、[api/files/[fileId]/route.ts#L20-L24](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/app/api/files/%5BfileId%5D/route.ts#L20-L24)
  - [naibaoActions.ts#L74-L79](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/naibaoActions.ts#L74-L79)
- **实测证据**：以 `member1@local.test` 实测请求：
  1. `GET /my-tasks` 直接渲染 `难度 X/5 · 紧急度 Y/5` 星级提示（正则 `/难度\s*\d\/5/` 命中）。
  2. `GET /projects/qa-seed-project-acceptance/progress` 直接暴露燃尽图 `今日剩余 X 点` 及热力图 `个 · Y 点` 权重数值。
  3. `GET /api/files/qa-seed-file-submission-4-1`（组员 B 的任务提交物）组员 A 请求返回 `HTTP 200`（且 `/files` 与项目文件库向全员暴露 `taskTitle` 与提交轮次）。
  4. `askNaibaoAction` 未校验 `team.role === "admin"` 且未传 `viewer` 过滤，将他人待审核任务计入普通组员的“等我审核的提交”。

### BUG-04：已撤回聊天消息原文在接口 JSON 与页面 RSC 数据中明文泄露
- **源码定位**：[queries.ts#L400-L425](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/queries.ts#L400-L425)、[api/teams/[teamId]/messages/route.ts#L26-L32](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/app/api/teams/%5BteamId%5D/messages/route.ts#L26-L32)、[ChatFeed.tsx#L234-L241](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/components/team/ChatFeed.tsx#L234-L241)
- **缺陷原因**：撤回逻辑仅依靠客户端组件 `ChatFeed` 根据 `withdrawnAt` 遮盖展示，服务端 SQL `getTeamMessages` 仍原样查出并下发 `m.content`。
- **实测证据**：组员 A 调用 `GET /api/teams/qa-seed-team-main/messages?before=9999-12-31%2023:59:59`，返回的 JSON 中 `qa-seed-message-withdrawn` 在带有 `"withdrawnAt": "2026-12-04 15:00:23"` 的同时，明文包含 `"content": "这是一条撤回展示样例。"`。

### BUG-05：补充提交文件校验失败导致任务在 `review` 状态永久卡死（状态机死锁）
- **源码定位**：[submissionActions.ts#L94-L133](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/submissionActions.ts#L94-L133)、[submissionActions.ts#L162-L167](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/submissionActions.ts#L162-L167)、[actions.ts#L312](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/actions.ts#L312)
- **缺陷原因**：`submitTaskAction` 先于文件校验和落盘（第 99 行）执行 `UPDATE task_submissions SET status = 'superseded' WHERE task_id = ? AND status = 'pending'`，再调用 `saveFilesToProject()`。当补充上传失败（如 0 字节文件、不支持后缀或超 20MB）抛出异常重定向后，旧 `pending` 轮已被作废而新轮次未插入，导致任务停留在 `review` 状态但没有任何 `pending` 记录：管理员审核直接空操作（`if (!sub) return;`），且直接改状态也被 `actions.ts:312` 拦截。
- **修复建议**：将文件校验、入库与作废旧 `pending` 轮次的顺序对调并包入事务（或先保存文件校验通过后再变更旧轮状态）。

### BUG-06：离队成员可继续删除原团队文件与相册照片，且持续收到原团队通知甚至新发表的审核评语
- **源码定位**：
  - 越权删文件/相册：[fileActions.ts#L75-L88](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/fileActions.ts#L75-L88)、[galleryActions.ts#L45-L56](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/galleryActions.ts#L45-L56)
  - 离队通知与实时泄露：[teamAdminActions.ts#L130-L143](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/teamAdminActions.ts#L130-L143)、[queries.ts#L476-L593](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/queries.ts#L476-L593)、[queries.ts#L663-L788](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/queries.ts#L663-L788)
  - 重启复活已退队负责人：[init.ts#L391-L401](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/db/init.ts#L391-L401)
- **实测证据**：
  1. `deleteFileAction` / `deletePhotoAction` 只校验 `uploaderId === user.id || isTeamAdmin(...)`，未校验 `isTeamMember()`，成员退队失去下载权（403）后仍可直接销毁曾上传的团队交付物与相册照片。
  2. 在隔离库将 `member2@local.test` 移出 `team_members` 后往 `QA-09` 插入一条新审核批注 `LEAKED_AFTER_LEAVE_NOTE`，调用 `getMyMentions` 和 `getReviewEvents` 实测仍返回 `mentionsCountAfterLeave: 1`、`reviewsCountAfterLeave: 3`，且 `leakedNewReviewNote: true`——已退队成员仍可看到退队后新生成的审核评语！
  3. `init.ts:391-401` 每次启动都将 `tasks.assignee_id` 重新写回 `task_assignees` 但从不清空旧字段，导致历史任务在服务重启后自动复活被移除的负责人。

### BUG-07：多管理员场景允许最后一名管理员自批退队，导致团队陷入零管理员死锁
- **源码定位**：[teamAdminActions.ts#L83-L86](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/teamAdminActions.ts#L83-L86) 对比 [teamAdminActions.ts#L96-L144](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/teamAdminActions.ts#L96-L144)
- **缺陷原因**：团队有 2 名管理员时，两人均可提交退队申请；随后互相或自批通过退队申请时，`reviewRequestAction` 未校验 `adminCount(req.teamId) <= 1` 亦未禁止审批自己的退队申请，可导致团队剩余 0 名管理员，永久无法管理或解散。

### BUG-08：头像上传对象字面量原型属性绕过白名单（`constructor` / `__proto__`）
- **源码定位**：[profileActions.ts#L9-L14,L30-L36](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/profileActions.ts#L9-L14)、[teamAdminActions.ts#L224-L229,L265-L271](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/teamAdminActions.ts#L224-L229)
- **实测证据**：使用普通对象 `{}` 的方括号查表未检查 `Object.hasOwn`。在本机 Node v24 实测构造 `Content-Type: constructor` 的 multipart 文件：`parsedFileType: "constructor"`，`typeof MIME_EXT["constructor"] === "function"`，`bypassesIfNotExt: true`，可直接绕过扩展名限制写入磁盘并在替换为正常头像后永久遗留孤儿文件。

### BUG-09：SSE 实时流存在定时器泄漏（无限空转查询）且长期连接不重校验成员资格与登录态注销
- **源码定位**：[api/teams/[teamId]/events/route.ts#L16-L51](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/app/api/teams/%5BteamId%5D/events/route.ts#L16-L51)
- **缺陷原因**：
  1. `ReadableStream` 未实现 `cancel()` 清理 `setInterval`，且 `controller.enqueue` 包在空 `try/catch` 中，流关闭后报错被静默吞掉，每 1.5 秒一次的 SQL 查询永不停止直到进程重启。
  2. `setInterval` 轮询中仅在握手时检一次 `getCurrentUser()` 与 `isTeamMember()`，成员被踢/退队或用户主动退出后，已建立的 SSE 连接仍持续推送群消息变更。

### BUG-10：跨团队头像 IDOR 越权读取与批量上传 UI 超限崩溃（`25MB` vs `90MB`）
- **源码定位**：
  - [api/avatar/[userId]/route.ts#L44-L83](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/app/api/avatar/%5BuserId%5D/route.ts#L44-L83)：`outsider@local.test` 实测请求 `GET /api/avatar/qa-seed-user-admin` 返回 `HTTP 200` 及对方 `ETag` 版本时间戳。
  - [next.config.ts#L8](file:///C:/Users/Hasumi/Projects/agile-platform-team/next.config.ts#L8) 限制 `bodySizeLimit: "25mb"`，但相册允许“一次 9 张 × 10MB = 90MB”、文件库允许“多选 × 20MB”，多选大文件直接触发 Next.js 413/未捕获异常而非友好逐文件错误提示。

---

## 四、P2 中危缺陷（Medium）

1. **BUG-11（工作台完成数双倍计数 & 计入已打回返工任务）**：[dashboardStats.ts#L18-L33](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/dashboardStats.ts#L18-L33) 未按 `DISTINCT task_id` 且未限定当前 `t.status = 'done'`。在隔离库实测将同一任务切换 `doing → done → doing → done → doing`（当前仍未完成），`getMyWeekDone` 实测从 `1` 虚增至 `3`（`deltaWhileTaskNotDone: 2`）。
2. **BUG-12（燃尽图/热力图/周报归属最早完成时间而非最近完成时间）**：[burndown.ts#L83-L93](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/burndown.ts#L83-L93)、[heatmap.ts#L68-L77](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/heatmap.ts#L68-L77)、[weeklyReport.ts#L157-L167](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/weeklyReport.ts#L157-L167) 均取 `ORDER BY changed_at ASC` 第一条 `done` 日志，导致上周完成、打回、本周才真正完成的任务永远消失在本周报表与近期燃尽曲线中。
3. **BUG-13（UTC+8 时区偏移 8 小时 & 周中截止漏查 & “今日截止”死代码）**：
   - `dashboardStats.ts` 直接用本地周一零点字符串对比 SQLite UTC `changed_at`，东八区周一 00:00~07:59 完成的任务错算入上周；
   - `naibaoActions.ts#L64-L70` 无 `Z` 解析 `updated_at` 且将本周截止上限错写成 `today` 而非周日；
   - [format.ts#L84-L90](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/format.ts#L84-L90) 中 `if (dueDate >= today) return null;`，实测 `dueState("2026-12-06", false) === null`，导致工作台、通知、我的任务三处“今日截止”标签成死代码；
   - `queries.ts#L671` 仅对比 `taskUpdatedAt > seenAt`，任务临期或跨天逾期后不触发新红点提醒。
4. **BUG-14（多前置依赖任务提前误报“任务已解锁”并抑制真正解锁通知）**：[taskLinks.ts#L141-L159](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/taskLinks.ts#L141-L159) 在仅完成 1 个前置时即触发 `unblocked` 通知且使用 `INSERT OR IGNORE`。在隔离库实测前置 `P1`、`P2` 中仅完成 `P1`（`P2` 仍为 `todo`），`task_events` 立即写入 `unblocked` 记录，且后续 `P2` 完成时因唯一索引被静默忽略。
5. **BUG-15（任务依赖闭环绕过 & 重复负责人 `UNIQUE` 500 崩溃）**：
   - [actions.ts#L220-L337](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/actions.ts#L220-L337) 允许给已完成任务新增未完成前置，也允许将前置任务从 `done` 退回 `todo/doing` 而不拦截已完成的下游任务；
   - 提交重复 `assigneeIds` 未去重且无事务保护，触发未捕获 `SQLITE_CONSTRAINT_UNIQUE` 崩溃导致部分写入（更新任务时先清空旧负责人再崩溃）。
6. **BUG-16（跨团队消息撤回漏洞 & 组员直接删除自己已提交的审核交付物）**：
   - [messageActions.ts#L80-L106](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/messageActions.ts#L80-L106) 校验前端传入的 `teamId` 成员身份，但更新消息不限制 `AND team_id = ?`，可用另一团队身份在 2 分钟内撤回已退出团队的消息；
   - [fileActions.ts#L75-L100](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/fileActions.ts#L75-L100) 与 `/files` 页面允许普通组员删除关联 `submission_id` 的交付物，导致审核中/已完成轮次变成 0 附件空交付。
7. **BUG-17（日历非法日期 `NaN` 页面崩溃与仅填结束时间静默丢失）**：实测 `GET /calendar?m=2026-99&d=2026-02-99` 返回 `200` 并直接渲染出 `"2026 年 99 月"`、日历网格消失以及 `"NaN月NaN日 undefined"`；[calendarActions.ts#L34-L41](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/calendarActions.ts#L34-L41) 允许空开始时间搭配结束时间入库，展示时直接显示 `"全天"`。
8. **BUG-18（`@提及` 前缀误匹配与同名丢人 & 文件搜索 LIKE 通配符未转义）**：[mentions.ts#L14-L53](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/mentions.ts#L14-L53) 无前后边界校验（输入 `@测试组员C` 或邮件会误触发 `@测试组` 通知，且仅匹配重名列表第一个用户）；`queries.ts#L345` 中 `LIKE` 未转义 `%` 和 `_`。
9. **BUG-19（多处前端组件状态与交互失效）**：
   - `MentionTextarea`：发送后不清空输入框、在搜索框按回车误发出半截 `@` 消息、中文输入法（IME）选词确认时不更新 `@` 候选词；
   - `ChatFeed`：加载历史消息后再触发 SSE/轮询刷新会丢掉第 50~51 条交界消息，拉取失败会永久置 `hasMore=false`；
   - `NaibaoDock`：请求异常无 `try/catch/finally` 会永久锁死在“奶包正在想…”；`localStorage` 键未按 `userId` 隔离，切号后泄露上一位用户的完整 AI 对话记录；
   - `ProfileDialog`：删除头像缺 `catch`、未选图按钮禁用逻辑反转（首次打不开选图状态）、不清空 `input.value` 导致无法重选同名文件；
   - `/files` 页面给普通组员错误渲染其他人的“删除”按钮（点击后跳转报错）；侧栏团队项目树在创建/删除团队项目后因缺少 `revalidatePath("/", "layout")` 不自动刷新；AI 任务规划器提交后按钮无禁用且清单不清空，连续点击会再次写入“0 个任务”；四列看板 `TaskCard` 审核栏双表单缺少 `min-w-0` 在桌面宽屏溢出裁切。
10. **BUG-20（移动端无任何退出登录入口 & 导航指示条裁切 & 奶包悬浮球遮挡侧栏）**：[layout.tsx#L36,L137-L174](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/app/(app)/layout.tsx#L36) 唯一的退出按钮放在 `<aside className="hidden md:flex">` 中，`< 768px` 屏幕下无退出入口；`MobileNav` 下划线被 `overflow-x-auto` 裁切；固定定位的 `NaibaoDock` 会遮挡多项目侧栏底部链接。

---

## 五、P3 低危缺陷（Low）

1. **BUG-21（解散团队与上传失败时磁盘文件清理不完整）**：`disbandTeamAction` 只删 `data/uploads/`，不清理 `team_photos`（`data/gallery/`）与团队头像（`data/team-avatars/`）；`deleteProjectAction` 不像 `deleteTaskAction` 那样置空 `team_messages.task_id` 留下悬空 UUID。
2. **BUG-22（同秒级 `created_at` 游标漏消息）**：SSE（`>`）和消息分页（`<`）均仅用 1 秒精度的 `created_at` 字符串做严格不等比较，同一秒连发多条消息时可能漏推或跨页漏加载。
3. **BUG-23（非成员访问团队聊天接口错返 HTTP 401）**：`/api/teams/[teamId]/events` 与 `/messages` 对“已登录但非团队成员”返回 `401` 而非 `403`（与 `/api/files`、`/api/gallery` 行为不一致）。
4. **BUG-24（不点退出直接切号登录不作废原 `sessions` 记录）**：[auth.ts#L12-L32](file:///C:/Users/Hasumi/Projects/agile-platform-team/src/lib/auth.ts#L12-L32) 直接签发新 Cookie，旧账号 30 天有效期 Token 仍在数据库有效；以及燃尽图大跨度（>120 天）抽样可能跳过 `today` 点导致红线错位、周报即将到期任务逾期标红对比 `startDate` 而非 `today` 等边界细节。

---

## 六、已核验通过项（客观测试边界声明）

以下控制机制经源码审计与实测确认有效，不在报告中误报：
- 登录 Cookie 采用 `randomUUID()` 拼接 64 位随机十六进制串、`httpOnly`、`sameSite: "lax"` 并在库中校验失效期，无法在客户端伪造。
- 密码存储采用 `bcryptjs`（cost=10）。
- `GET /api/files/[fileId]`、`GET /api/gallery/[photoId]`、`GET /api/team-avatar/[teamId]` 均能拦截匿名（401）及外团队成员（403）跨团队越权下载。
- 任务依赖环检测（三色 DFS `findCycle`）及跨项目前置过滤逻辑严谨；SQLite `PRAGMA foreign_keys = ON` 已启用且迁移 `finally` 正确恢复。
- `mentions.ts` 已正确转义用户名正则元字符（`escapeRegExp`），不会因特殊字符抛正则语法错误。
