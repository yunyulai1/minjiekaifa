// 项目起止日期校验（新建项目与后续编辑共用）
import { isValidDate } from "./calendar";

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 校验项目起止日期：格式合法且真实存在，结束日期不能早于开始日期。
 *  返回错误文案；合法返回 null（允许起止日期为空）。 */
export function projectDateError(
  startDate: string | null,
  endDate: string | null
): string | null {
  if (startDate && (!DATE_ONLY_RE.test(startDate) || !isValidDate(startDate))) {
    return "开始日期格式不正确";
  }
  if (endDate && (!DATE_ONLY_RE.test(endDate) || !isValidDate(endDate))) {
    return "结束日期格式不正确";
  }
  if (startDate && endDate && endDate < startDate) {
    return "结束日期不能早于开始日期";
  }
  return null;
}
