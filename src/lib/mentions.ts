// @提及 解析：按成员名长度降序做最长前缀匹配，避免"张三"吞掉"张三丰"
// 注意：名字中出现正则特殊字符需转义

export interface MentionUser {
  id: string;
  name: string;
  /** 邮箱只用于下拉列表里区分同名成员（不参与 @ 文本解析） */
  email?: string;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 构造 @(张三丰|张三|李四) 形式的全局正则；名字按长度降序，长名优先匹配。
 *  边界规则（V23）：
 *  - @ 前面不能是字母/数字/下划线/@/%/+/-/.（邮箱 test@qq.com 里的 @ 不算提及）
 *  - 名字后面必须是真正的边界：不能再接任何语言的字母/数字（\p{L}\p{N}），
 *    也不能紧跟「. + 英文字母」（避开域名 .com）。
 *  这样 "test@qq.com" 不会被判成 @qq，输入 "@测试组员C" 也不会误触 @测试组。 */
function buildMentionMatcher(members: MentionUser[]) {
  const sorted = [...members]
    .filter((m) => m.name.length > 0)
    .sort((a, b) => b.name.length - a.name.length);
  if (sorted.length === 0) return null;
  const re = new RegExp(
    `(?<![\\w.@%+-])@(${sorted
      .map((m) => escapeRegExp(m.name))
      .join("|")})(?![\\p{L}\\p{N}_@-]|\\.[A-Za-z])`,
    "gu"
  );
  return { sorted, re };
}

/** 提取内容中被 @ 的用户（去重，按出现顺序） */
export function parseMentions(content: string, members: MentionUser[]): MentionUser[] {
  const matcher = buildMentionMatcher(members);
  if (!matcher) return [];
  const found = new Map<string, MentionUser>();
  for (const match of content.matchAll(matcher.re)) {
    const u = matcher.sorted.find((m) => m.name === match[1]);
    if (u) found.set(u.id, u);
  }
  return [...found.values()];
}

export type MentionSegment = { text: string; userId?: string };

/** 把内容切成 [普通文本, @提及, 普通文本, ...] 片段，供渲染时高亮 @名字 */
export function splitMentions(content: string, members: MentionUser[]): MentionSegment[] {
  const matcher = buildMentionMatcher(members);
  if (!matcher) return [{ text: content }];

  const segments: MentionSegment[] = [];
  let last = 0;
  for (const match of content.matchAll(matcher.re)) {
    const idx = match.index ?? 0;
    if (idx > last) segments.push({ text: content.slice(last, idx) });
    const u = matcher.sorted.find((m) => m.name === match[1]);
    segments.push({ text: `@${match[1]}`, userId: u?.id });
    last = idx + match[0].length;
  }
  if (last < content.length) segments.push({ text: content.slice(last) });
  return segments;
}
