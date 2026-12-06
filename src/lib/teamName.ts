// 团队名称规则（V23）：新建团队与改名共用同一套校验，避免出现
// 「新建时 1 个字能过、改名时 1 个字被拒」的不一致。
export const TEAM_NAME_MIN = 2;
export const TEAM_NAME_MAX = 20;

/** 返回错误文案；合法返回 null */
export function teamNameError(name: string): string | null {
  if (!name) return "请填写团队名称";
  if (name.length < TEAM_NAME_MIN || name.length > TEAM_NAME_MAX) {
    return `团队名称需 ${TEAM_NAME_MIN}~${TEAM_NAME_MAX} 个字`;
  }
  return null;
}
