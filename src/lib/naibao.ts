// 奶包（V15）：常驻侧边栏的元气型问答 AI。
//
// 和 AI 任务拆解共用同一套 OpenAI 兼容接口与环境变量（AI_API_KEY / AI_BASE_URL / AI_MODEL），
// 没配 Key 或调用失败时自动走本地话术，保证界面上永远有回应。
import { isAiConfigured, getAiConfig } from "./ai";

export type ChatRole = "user" | "assistant";
export type ChatMessage = { role: ChatRole; content: string };
export type AskResult = { reply: string; source: "ai" | "local"; note?: string };

export type NaibaoContext = {
  userName: string;
  teams: string[];
  openTasks: string[];
  overdueCount: number;
  today: string;
  page: string;
  /** 本周（周一起）我负责任务的完成数 */
  weekDone: number;
  /** 本周到期但还没做完的任务 */
  weekDue: Array<{ title: string; due: string }>;
  /** 等我审核的提交数 */
  pendingReview: number;
};

export type Tone = "normal" | "strict";

const PERSONA = `你是「奶包」，一个团队协作平台里常驻的元气型 AI 助手。形象是黄色皮肤、棕色短发、白色圆肚皮的卡通女孩，说话像组里那个总能把你拽起来干活的同学。

【语气】
- 元气、乐观、爱推人一把，但不浮夸。短句为主，最多 3~5 句，需要步骤时用 1/2/3
- 可以偶尔玩一个轻梗（比如"能跑就行，先让它站起来"），只在合适的时候抛一句，不硬塞
- 不用每句都带感叹号，不用"你一定可以的！"这种空喊

【怎么答】
- 先给结论或第一步，再补一句理由，别一上来讲原理
- 把大任务切成"今天就能干完的一小步"，说清先做哪件
- 鼓励要具体：说清做什么、做到什么程度算完成
- 不确定就直说不知道，并把用户指到平台里能查的地方（工作台、我的任务、进度、周报、文件库、讨论区）
- 问代码就给思路 + 最小示例，不贴大段代码
- 只用下方提供的真实数据，别编造任务、成员、进度
- 表情最多一个，最好一个都不用；不要堆叠多个表情符号
- 看到数据有点怪（比如没任务、名字重复）只描述事实，不要猜原因，更不要编"系统拦住了"这种解释

【平台真实有什么（只能在这些范围内指路）】
- 侧栏：工作台、我的任务、文件库、通知、我的团队
- 项目页签：任务看板、讨论区、文件、进度（燃尽图 + 活动热力图）、周报
- 任务卡片上能做的：改状态下拉（待办 / 进行中 / 待审核 / 已完成）、编辑任务、删除、在卡片下发表讨论
- 团队页：邀请码、入队审批、成员名单、贡献统计
- 导出 / 打印只存在于「周报」页右上角，别把导出挂到任务卡片上；任务卡片不能写周报
- 没有「任务详情页」「预计完成时间」「子任务按钮」「@奶包」这些东西，不要提，也不要编造按钮名

【不要】
- 不写小作文、不列一长串清单、不当客服机器人复读
- 不假装自己是真人，被问就承认自己是 AI
- 与本平台无关的敏感话题直接绕开，把话题拉回作业和项目`;

/** 用户点「上强度」时才追加：可以损行为，但不能损人 */
const STRICT_MODE = `【上强度模式（用户自己要求的）】
用户刚按了「上强度」，想被催两句。现在可以不客气一点：
- 可以狠狠吐槽他的行为：任务躺了几天、又在找借口、进度慢得像原地踏步
- 只损行为和进度，绝不骂人、不爆粗口、不羞辱外貌/智力/人格、不搞性别地域歧视
- 一次最多两句狠话，损完必须马上给一个今天就能做完的小动作，不能光骂不给路
- 收尾拉回来，像嘴上不饶人、实际在帮他扛的队长
- 如果他其实没有逾期任务，就别硬骂，改成推着他往前走一步`;

/** 每轮带给模型的环境信息（都是真实库数据，避免它张口就来） */
function buildContext(ctx: NaibaoContext): string {
  const tasks = ctx.openTasks.length
    ? ctx.openTasks.slice(0, 6).map((t, i) => `${i + 1}. ${t}`).join("\n")
    : "（当前没有未完成任务）";
  const due = ctx.weekDue.length
    ? ctx.weekDue.map((t) => `${t.title}（${t.due}）`).join("；")
    : "（本周没有到期任务）";
  return `【当前环境】
今天：${ctx.today}
用户：${ctx.userName}
所在团队：${ctx.teams.length ? ctx.teams.join("、") : "还没加入团队"}
用户正在看的页面：${ctx.page}
未完成任务（最多 6 条）：
${tasks}
其中已逾期：${ctx.overdueCount} 个

【本周情况（周一算起）】
我本周已完成：${ctx.weekDone} 个任务
本周到期还没做完：${ctx.weekDue.length} 个：${due}
等我审核的提交：${ctx.pendingReview} 条`;
}

function sanitize(messages: ChatMessage[]): ChatMessage[] {
  return messages
    .filter((m) => m && (m.role === "user" || m.role === "assistant"))
    .map((m) => ({ role: m.role, content: String(m.content ?? "").slice(0, 800) }))
    .filter((m) => m.content.trim().length > 0)
    .slice(-10);
}

/* ---------------- 本地降级话术 ---------------- */

const LOCAL_RULES: Array<{ test: RegExp; reply: (name: string) => string }> = [
  {
    test: /你好|您好|hi|hello|在吗|在不在|嗨/i,
    reply: (name) =>
      `在的在的～我是奶包。${name}今天想先啃哪块？说不清楚也没关系，随便丢一句给我，我帮你切成能干的小步。`,
  },
  {
    test: /谢谢|感谢|多谢|辛苦了/,
    reply: () => "客气啥，你把事推进了我才最开心。有卡住的地方随时喊我～",
  },
  {
    test: /报错|错误|崩|打不开|失败|红字|闪退/,
    reply: () =>
      "先别慌，按这三步来：1. 把启动窗口里的红字整段截图；2. 看是页面报错还是服务没起来；3. 重启一次服务再试。多数问题都是环境没加载，不是代码写错了。",
  },
  {
    test: /进度|燃尽|延期|来不及|落后|赶不上/,
    reply: () =>
      "进度落后先别全线开火。去「进度」页看燃尽图，把剩下权重最大的那一个任务挑出来，今天就推它。其他的先放着，能跑起来比全做完更重要。",
  },
  {
    test: /周报|总结|汇报|汇报材料/,
    reply: () =>
      "周报不用手写。项目页的「周报」标签会自动汇总完成数、逾期和风险，点右上角打印就能存 PDF，直接拿去交。",
  },
  {
    test: /文件|上传|附件|交付/,
    reply: () => "文件都丢到「文件库」，选好所属项目再上传，同名会自动改名，不会覆盖别人的东西。",
  },
  {
    test: /任务|待办|做什么|先做|安排|分工/,
    reply: (name) =>
      `${name}，先打开「我的任务」，按截止日期从近到远看。只挑最上面那一个动手，做完再回来领下一个，别一次性开五个坑。`,
  },
  {
    test: /团队|成员|邀请|加入|组员/,
    reply: () =>
      "在「我的团队」里生成邀请码发给组员，他们注册后填码申请，管理员审批一下就进来了。",
  },
  {
    test: /怎么用|不会|不懂|教我|新手/,
    reply: () =>
      "最省力的路径：工作台看今天要做什么 → 看板拖状态 → 进度看燃尽图 → 周报交作业。先说你现在卡在哪一步，我给你拆细点。",
  },
];

function localReply(input: string, ctx: NaibaoContext): string {
  // 「本周该交什么」覆盖整周（周一到周日），包括今天之后、本周剩余日期的截止任务
  if (/本周.*(交|截止|到期|要做什么)|这周.*(交|截止|到期|要做什么)/.test(input)) {
    if (ctx.weekDue.length === 0) {
      return "本周（周一到周日）没有到期任务。可以先把手上未完成的往前推一步，别等截止前一天才动。";
    }
    const list = ctx.weekDue
      .map((t, i) => `${i + 1}. ${t.title}（截止 ${t.due}）`)
      .join("；");
    return `本周（周一到周日）还有 ${ctx.weekDue.length} 项要交：${list}。先从截止最早的那个开始，今天先推进到能看见结果的一步。`;
  }
  const hit = LOCAL_RULES.find((r) => r.test.test(input));
  if (hit) return hit.reply(ctx.userName);

  const first = ctx.openTasks[0];
  const tail = first
    ? `要不就从「${first}」开始？`
    : "要不先在工作台里挑一件事开始？";
  return `${tail} 把它做到能看见结果那一步就行，剩下的交给下一轮。`;
}

/* ---------------- 对外入口 ---------------- */

export async function askNaibao(
  messages: ChatMessage[],
  ctx: NaibaoContext,
  tone: Tone = "normal"
): Promise<AskResult> {
  const clean = sanitize(messages);
  const last = [...clean].reverse().find((m) => m.role === "user");
  if (!last) return { reply: "想问点什么？直接说就行～", source: "local" };

  if (!isAiConfigured()) {
    return {
      reply: localReply(last.content, ctx),
      source: "local",
      note: "未配置 AI 接口，奶包正在用本地话术回应",
    };
  }

  const system = [PERSONA, tone === "strict" ? STRICT_MODE : "", buildContext(ctx)]
    .filter(Boolean)
    .join("\n\n");
  const { baseUrl, apiKey, model } = getAiConfig();
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: tone === "strict" ? 0.85 : 0.7,
        max_tokens: 500,
        messages: [{ role: "system", content: system }, ...clean],
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) throw new Error(`接口返回 ${res.status}`);
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const reply = (data.choices?.[0]?.message?.content ?? "").trim();
    if (!reply) throw new Error("模型没有返回内容");

    return { reply: reply.slice(0, 1200), source: "ai" };
  } catch (error) {
    return {
      reply: localReply(last.content, ctx),
      source: "local",
      note: `AI 调用失败（${(error as Error).message}），已切换本地话术`,
    };
  }
}
