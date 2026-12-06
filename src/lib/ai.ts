// AI 任务拆解（V14）：把一句模糊需求拆成可执行的子任务。
//
// 两种模式自动切换：
//   1) 配了 AI_API_KEY → 调 OpenAI 兼容接口（DeepSeek / 通义千问 / 硅基流动 / OpenAI 都行）
//   2) 没配或调用失败 → 本地规则拆解（关键词命中 + 通用研发流程模板），并在界面明确标注
//
// 需要配置的环境变量（写在项目根目录 .env.local）：
//   AI_API_KEY=sk-xxxx
//   AI_BASE_URL=https://api.deepseek.com        # 可选，默认 DeepSeek
//   AI_MODEL=deepseek-chat                      # 可选
import type { PlanItem, PlanResult } from "./aiTypes";

const BASE_URL = (process.env.AI_BASE_URL || "https://api.deepseek.com").replace(/\/+$/, "");
const API_KEY = process.env.AI_API_KEY || "";
const MODEL = process.env.AI_MODEL || "deepseek-chat";

export function isAiConfigured(): boolean {
  return API_KEY.trim().length > 0;
}

/** 奶包等其他 AI 功能复用同一套接口配置 */
export function getAiConfig() {
  return { baseUrl: BASE_URL, apiKey: API_KEY, model: MODEL };
}

const SYSTEM_PROMPT = `你是一个敏捷开发团队的任务拆解助手。把用户提出的一项需求，拆成 3~7 个可由单个成员独立完成的任务。

要求：
1. 标题 6~18 个汉字，动词开头，具体可执行（例如"实现登录接口与密码校验"，不要写"登录模块"这种笼统说法）
2. 只拆「做这个需求需要做的事」，不要写开会、汇报、总结这类管理动作
3. difficulty 表示实现复杂度，1~5 的整数
4. urgency 表示时间紧迫程度，1~5 的整数
5. 不要和已有任务重复
6. 只输出 JSON，不要任何解释文字，格式严格为：
{"tasks":[{"title":"...","difficulty":3,"urgency":3}]}`;

function clampStar(value: unknown, fallback = 3): number {
  const n = Number(value);
  if (!Number.isInteger(n)) return fallback;
  return Math.max(1, Math.min(5, n));
}

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("模型返回里没有 JSON");
  return JSON.parse(text.slice(start, end + 1));
}

/** 把模型返回的数据收敛成合法条目，脏数据直接丢掉 */
function normalize(raw: unknown, existingTitles: string[]): PlanItem[] {
  const list =
    typeof raw === "object" && raw !== null && Array.isArray((raw as { tasks?: unknown }).tasks)
      ? ((raw as { tasks: unknown[] }).tasks as unknown[])
      : [];
  const existing = new Set(existingTitles.map((t) => t.trim()));
  const items: PlanItem[] = [];
  for (const entry of list) {
    if (typeof entry !== "object" || entry === null) continue;
    const title = String((entry as { title?: unknown }).title ?? "").trim();
    if (!title || title.length > 60 || existing.has(title)) continue;
    items.push({
      title,
      difficulty: clampStar((entry as { difficulty?: unknown }).difficulty, 3),
      urgency: clampStar((entry as { urgency?: unknown }).urgency, 3),
    });
    if (items.length >= 8) break;
  }
  return items;
}

/* ---------------- 本地降级：关键词 + 通用流程 ---------------- */

const RULES: Array<{ test: RegExp; title: string; difficulty: number; urgency: number }> = [
  { test: /登录|注册|账号|鉴权|认证|密码/, title: "实现登录注册与密码校验", difficulty: 3, urgency: 4 },
  { test: /看板|拖拽|任务流转|状态/, title: "实现任务看板与状态流转", difficulty: 4, urgency: 4 },
  { test: /图表|统计|燃尽|趋势|报表|周报|数据可视/, title: "实现数据统计与可视化图表", difficulty: 4, urgency: 3 },
  { test: /上传|下载|文件|附件|文档/, title: "实现文件上传、存储与下载", difficulty: 3, urgency: 3 },
  { test: /聊天|消息|讨论|实时|通知/, title: "实现实时消息与通知提醒", difficulty: 4, urgency: 3 },
  { test: /权限|审批|成员|角色|管理员/, title: "实现成员权限与审批流程", difficulty: 3, urgency: 3 },
  { test: /搜索|筛选|过滤|排序/, title: "实现列表搜索与条件筛选", difficulty: 2, urgency: 3 },
  { test: /导出|PDF|打印|下载报告/, title: "实现报告导出与打印排版", difficulty: 3, urgency: 2 },
  { test: /支付|订单|结算|下单/, title: "实现订单创建与支付流程", difficulty: 4, urgency: 4 },
];

/** 从需求里提炼一个短主题，用于本地模板的标题前缀 */
function topicOf(input: string, projectName: string): string {
  const head = input.split(/[，。；：,;:\n]/)[0].trim();
  const cleaned = head
    .replace(/^(帮我|帮忙|我们|我想|我要|需要|想要|做一个|做个|搞一个|开发一个|实现一个|实现)+/g, "")
    .trim();
  return (cleaned || head || projectName || "该需求").slice(0, 14);
}

function localPlan(input: string, projectName: string): PlanItem[] {
  const text = input.trim();
  const topic = topicOf(text, projectName);
  const hits = RULES.filter((r) => r.test.test(text)).map((r) => ({
    title: r.title,
    difficulty: r.difficulty,
    urgency: r.urgency,
  }));

  const base: PlanItem[] = [
    { title: `${topic}：梳理需求与验收标准`, difficulty: 2, urgency: 3 },
    { title: `${topic}：设计页面结构与交互`, difficulty: 2, urgency: 3 },
    { title: `${topic}：实现核心功能`, difficulty: 4, urgency: 4 },
    { title: `${topic}：联调数据与接口`, difficulty: 3, urgency: 3 },
    { title: `${topic}：测试并修复问题`, difficulty: 3, urgency: 3 },
  ];

  const merged = [...hits];
  for (const item of base) {
    if (merged.length >= 6) break;
    if (!merged.some((m) => m.title === item.title)) merged.push(item);
  }
  return merged.slice(0, 7);
}

/* ---------------- 对外统一入口 ---------------- */

export async function decomposeTask(
  input: string,
  context: { projectName: string; existingTitles: string[] }
): Promise<PlanResult> {
  const trimmed = input.trim();
  if (trimmed.length < 4) {
    return { items: [], source: "local", note: "需求描述太短，请至少写一句完整的话" };
  }

  if (!isAiConfigured()) {
    return {
      items: localPlan(trimmed, context.projectName),
      source: "local",
      note: "未配置 AI 接口，以下由本地规则拆解",
    };
  }

  try {
    const existing = context.existingTitles.slice(0, 20).join("、") || "无";
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `项目：${context.projectName}\n已有任务：${existing}\n需求：${trimmed}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) throw new Error(`接口返回 ${res.status}`);

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? "";
    const items = normalize(extractJson(content), context.existingTitles);
    if (items.length === 0) throw new Error("模型没有给出可用任务");

    return { items, source: "ai" };
  } catch (error) {
    return {
      items: localPlan(trimmed, context.projectName),
      source: "local",
      note: `AI 调用失败（${(error as Error).message}），已改用本地规则`,
    };
  }
}
