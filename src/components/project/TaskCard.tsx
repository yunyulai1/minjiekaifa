import {
  updateTaskStatusAction,
  addCommentAction,
} from "@/lib/actions";
import { startTaskAction, submitTaskAction, reviewSubmissionAction } from "@/lib/submissionActions";
import {
  formatDate,
  formatDateTime,
  formatSize,
  dueState,
  localToday,
  STATUS_LABEL,
  SUBMISSION_STATUS_LABEL,
} from "@/lib/format";
import UserAvatar from "@/components/UserAvatar";
import Icon from "@/components/Icon";
import type { TaskWithLinks, CommentWithUser, TaskFeedItem, TaskStatus, SubmissionWithMeta, SubmissionStatus } from "@/db/types";
import TaskEditForm from "./TaskEditForm";
import DeleteTaskButton from "./DeleteTaskButton";

/** 星级字符串："★★★☆☆"（仅管理员端显示，组员端完全不渲染） */
function starString(n: number): string {
  return "★".repeat(n) + "☆".repeat(5 - n);
}

/** V10：提交轮次状态徽章配色 */
function submissionBadge(status: SubmissionStatus): string {
  switch (status) {
    case "approved":
      return "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
    case "rejected":
      return "border-red-200 bg-red-50 text-red-600 dark:border-red-800 dark:bg-red-900/40 dark:text-red-300";
    case "superseded":
      return "border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-700/50 dark:text-slate-400";
    default:
      return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
  }
}

/** 看板任务卡片。
 *  权限差异体现在渲染层：状态控件/删除/编辑/星级仅 isAdmin 可见；
 *  组员看到自己负责任务的操作按钮（开始任务 / 提交审核 / 补充提交）。
 *  V7：显示前置任务徽章（含阻塞标记）；讨论区合并任务评论与关联的团队聊天消息。
 *  V10：任务在「待审核」时管理员用通过/打回表单审核（写审核记录）；
 *      提交时间线展示每一轮提交的文件与审核结果（旧轮次永久保留，可回溯）。 */
export default function TaskCard({
  task,
  comments,
  chatMessages,
  submissions,
  isAdmin,
  members,
  prereqTasks,
}: {
  task: TaskWithLinks;
  comments: CommentWithUser[];
  chatMessages: TaskFeedItem[];
  submissions: SubmissionWithMeta[];
  isAdmin: boolean;
  members: Array<{ id: string; name: string }>;
  prereqTasks: Array<{ id: string; title: string; status: TaskStatus }>;
}) {
  // 已提交待审核的任务不再向组员标逾期/今日截止（等审核不算拖延）
  const isClosedForDue = task.status === "done" || task.status === "review";
  const daysOverdue = dueState(task.dueDate, isClosedForDue);
  const dueToday = !isClosedForDue && task.dueDate === localToday();

  // V7：存在未完成的前置任务 = 被阻塞（宽松版：可进行中，不可已完成）
  const blocked = task.prerequisites.some((p) => p.status !== "done");

  // V22：当前页面展示的最新待审核轮次。审核表单把它带到服务端，
  // 若组员在看页面期间又补交了一版，服务端会拒绝按旧页面审核并要求刷新。
  const pendingSubmission =
    [...submissions].reverse().find((s) => s.status === "pending") ?? null;
  // 最近一轮提交被打回时，把打回原因直接展示在卡片上，不用展开提交记录才能看到
  const latestSubmission = submissions[submissions.length - 1] ?? null;
  const rejectedSubmission =
    latestSubmission?.status === "rejected" ? latestSubmission : null;

  // 合并讨论流：任务内评论 + 关联的团队聊天消息，按时间混排
  const feed: TaskFeedItem[] = [
    ...comments.map((c) => ({
      source: "comment" as const,
      id: c.id,
      userName: c.userName,
      content: c.content,
      createdAt: c.createdAt,
    })),
    ...chatMessages,
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const renderFeedItem = (f: TaskFeedItem) => (
    <div
      key={`${f.source}-${f.id}`}
      className="rounded-lg bg-slate-50 px-2 py-1.5 text-xs dark:bg-slate-700/60"
    >
      <div className="flex items-center gap-2">
        <span className="font-medium text-slate-700 dark:text-slate-200">{f.userName}</span>
        <span className="text-[10px] text-slate-400 dark:text-slate-500">
          {formatDateTime(f.createdAt)}
        </span>
        {f.source === "chat" && (
          <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-600 dark:bg-blue-900/50 dark:text-blue-300">
            团队聊天室
          </span>
        )}
      </div>
      <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-300">
        {/* V8：已撤回的关联聊天消息显示占位 */}
        {f.withdrawnAt ? (
          <span className="italic text-slate-400 dark:text-slate-500">
            此消息已撤回
          </span>
        ) : (
          f.content
        )}
      </p>
    </div>
  );

  return (
    <div
      className={`relative overflow-hidden rounded-xl border bg-white px-3 py-2.5 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover dark:bg-slate-800 ${
        daysOverdue !== null
          ? "border-red-300 dark:border-red-800"
          : "border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600"
      }`}
    >
      {/* V9 左侧状态色条；V10 待审核=琥珀渐变 */}
      <span
        className={`absolute inset-y-0 left-0 w-1 ${
          task.status === "done"
            ? "bg-emerald-500"
            : task.status === "review"
              ? "bg-gradient-to-b from-amber-500 to-orange-500"
              : task.status === "doing"
                ? "bg-gradient-to-b from-blue-500 to-indigo-500"
                : "bg-slate-300 dark:bg-slate-600"
        }`}
      />
      <div className="flex flex-wrap items-start justify-between gap-1">
        <p className="min-w-[9rem] flex-1 break-words text-sm font-medium leading-snug text-slate-800 dark:text-slate-100">
          {task.title}
        </p>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          {daysOverdue !== null ? (
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-900/50 dark:text-red-300">
              逾期{daysOverdue > 0 ? ` ${daysOverdue} 天` : ""}
            </span>
          ) : dueToday ? (
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-900/50 dark:text-red-300">
              今日截止
            </span>
          ) : null}
          {isAdmin && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] leading-none text-amber-700 dark:border-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
              难{starString(task.difficulty)}·急{starString(task.urgency)}
            </span>
          )}
        </div>
      </div>

      {task.description && (
        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {task.description}
        </p>
      )}

      {rejectedSubmission && (
        <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs dark:border-red-900/60 dark:bg-red-900/20">
          <p className="font-semibold text-red-700 dark:text-red-300">
            第 {rejectedSubmission.round} 次提交已被打回
            {rejectedSubmission.reviewerName ? ` · 审核人：${rejectedSubmission.reviewerName}` : ""}
          </p>
          <p className="mt-0.5 break-words leading-relaxed text-red-600 dark:text-red-300">
            打回原因：{rejectedSubmission.reviewNote || "管理员未填写具体原因，请查看提交记录或联系管理员"}
          </p>
        </div>
      )}

      {/* V7 前置任务徽章：✓/⏳ + 标题；存在未完成前置时显示阻塞标记 */}
      {task.prerequisites.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {task.prerequisites.map((p) => (
            <span
              key={p.id}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                p.status === "done"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                  : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
              }`}
            >
              {p.status === "done" ? (
                <Icon name="check" className="h-3 w-3" />
              ) : (
                <Icon name="clock" className="h-3 w-3" />
              )}
              前置：{p.title}
            </span>
          ))}
          {blocked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
              <Icon name="alert" className="h-3 w-3" />
              等待前置完成
            </span>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
        {task.assignees.length > 0 ? (
          <span className="flex items-center gap-1">
            <span className="flex -space-x-1.5">
              {task.assignees.map((a) => (
                <UserAvatar
                  key={a.id}
                  userId={a.id}
                  name={a.name}
                  size={20}
                  className="border border-white dark:border-slate-800"
                />
              ))}
            </span>
            {task.assignees.map((a) => a.name).join("、")}
          </span>
        ) : (
          <span>未指派</span>
        )}
        {task.dueDate && (
          <span className={daysOverdue !== null ? "font-medium text-red-600 dark:text-red-400" : ""}>
            截止 {formatDate(task.dueDate)}
          </span>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-700">
        {isAdmin ? (
          task.status === "review" ? (
            <>
              {/* V10：待审核卡片 → 通过/打回（写审核记录 + 通知组员） */}
              <form
                action={reviewSubmissionAction}
                className="flex min-w-0 flex-1 flex-col gap-1"
              >
                <input type="hidden" name="taskId" value={task.id} />
                <input type="hidden" name="submissionId" value={pendingSubmission?.id ?? ""} />
                <input type="hidden" name="decision" value="approve" />
                <input
                  name="reviewNote"
                  placeholder="通过评语（可选）"
                  maxLength={300}
                  className="min-w-0 rounded-lg border border-slate-200 px-2 py-1 text-xs outline-none focus:border-emerald-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-lg bg-emerald-600 px-2 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-700"
                >
                  通过（任务完成）
                </button>
              </form>
              <form
                action={reviewSubmissionAction}
                className="flex min-w-0 flex-1 flex-col gap-1"
              >
                <input type="hidden" name="taskId" value={task.id} />
                <input type="hidden" name="submissionId" value={pendingSubmission?.id ?? ""} />
                <input type="hidden" name="decision" value="reject" />
                <input
                  name="reviewNote"
                  placeholder="打回原因（建议填写）"
                  maxLength={300}
                  className="min-w-0 rounded-lg border border-slate-200 px-2 py-1 text-xs outline-none focus:border-red-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-lg bg-red-50 px-2 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-100 dark:bg-red-900/40 dark:text-red-300 dark:hover:bg-red-900/60"
                >
                  打回（回到进行中）
                </button>
              </form>
            </>
          ) : (
            <>
              <form action={updateTaskStatusAction} className="flex flex-1 items-center gap-1">
                <input type="hidden" name="taskId" value={task.id} />
                <select
                  name="status"
                  defaultValue={task.status}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
                >
                  <option value="todo">待办</option>
                  <option value="doing">进行中</option>
                  {/* V7：被阻塞时"已完成"不可选（服务端仍兜底拦截） */}
                  <option value="done" disabled={blocked}>
                    已完成{blocked ? "（有前置未完成）" : ""}
                  </option>
                </select>
                <button
                  type="submit"
                  className="shrink-0 rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-600 transition hover:bg-blue-100 dark:bg-blue-900/40 dark:text-blue-300 dark:hover:bg-blue-900/60"
                >
                  更新
                </button>
              </form>
              <DeleteTaskButton taskId={task.id} taskTitle={task.title} />
            </>
          )
        ) : task.status === "todo" ? (
          <>
            {/* V10：组员自己开始任务 */}
            <form action={startTaskAction} className="flex flex-1">
              <input type="hidden" name="taskId" value={task.id} />
              <button
                type="submit"
                className="flex-1 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-2 py-1.5 text-xs font-medium text-white transition hover:from-blue-700 hover:to-indigo-700"
              >
                开始任务
              </button>
            </form>
          </>
        ) : task.status === "doing" || task.status === "review" ? (
          <>
            {/* V10：组员提交审核（必须带文件）/ 待审核期间补充提交更新 */}
            <form action={submitTaskAction} className="flex-1 space-y-1.5">
              <input type="hidden" name="taskId" value={task.id} />
              <label className="block cursor-pointer">
                <input
                  name="file"
                  type="file"
                  multiple
                  required
                  className="block w-full text-xs text-slate-500 file:mr-2 file:rounded-lg file:border-0 file:bg-blue-50 file:px-2.5 file:py-1.5 file:text-xs file:font-medium file:text-blue-600 hover:file:bg-blue-100 dark:text-slate-400 dark:file:bg-blue-900/40 dark:file:text-blue-300"
                />
              </label>
              <div className="flex gap-1">
                <input
                  name="note"
                  placeholder={task.status === "review" ? "更新说明（可选）" : "提交说明（可选）"}
                  maxLength={300}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1 text-xs outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-2.5 py-1 text-xs font-medium text-white transition hover:from-blue-700 hover:to-indigo-700"
                >
                  {task.status === "review" ? "补充提交" : "提交审核"}
                </button>
              </div>
            </form>
          </>
        ) : (
          <span
            className={`flex-1 rounded-lg px-2 py-1 text-xs font-medium ${
              task.status === "done"
                ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300"
                : task.status === "doing"
                  ? "bg-blue-50 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300"
            }`}
          >
            {STATUS_LABEL[task.status]}
          </span>
        )}
      </div>

      {/* V10：提交时间线（每一轮的文件与审核结果，全员可见，旧轮次永久保留） */}
      {submissions.length > 0 && (
        <details open={task.status === "review"} className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-700">
          <summary className="cursor-pointer select-none text-xs font-medium text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400">
            提交记录（{submissions.length} 轮，可回溯）
          </summary>
          <ul className="mt-2 space-y-2">
            {submissions.map((s) => (
              <li key={s.id} className="rounded-lg bg-slate-50 px-2 py-1.5 text-xs dark:bg-slate-700/60">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    第 {s.round} 次提交
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">
                    {s.submitterName} · {formatDateTime(s.createdAt)}
                  </span>
                  <span
                    className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${submissionBadge(s.status)}`}
                  >
                    {SUBMISSION_STATUS_LABEL[s.status]}
                  </span>
                </div>
                {s.note && (
                  <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-300">
                    说明：{s.note}
                  </p>
                )}
                {s.files.length > 0 && (
                  <p className="mt-1 flex flex-wrap gap-1.5">
                    {s.files.map((f) => (
                      <a
                        key={f.id}
                        href={`/api/files/${f.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] text-blue-600 hover:underline dark:bg-blue-900/40 dark:text-blue-300"
                      >
                        <Icon name="paperclip" className="h-3 w-3" />
                        {f.name}（{formatSize(f.size)}）
                      </a>
                    ))}
                  </p>
                )}
                {s.reviewNote && (
                  <p className="mt-1 leading-relaxed text-slate-500 dark:text-slate-400">
                    审核意见（{s.reviewerName}）：{s.reviewNote}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* 编辑面板：仅管理员（折叠，免客户端状态） */}
      {isAdmin && <TaskEditForm task={task} members={members} prereqTasks={prereqTasks} />}

      {/* 讨论区（V7：合并任务评论与关联的团队聊天消息）
          V22：默认展示最新 5 条；更早的讨论放进可展开的 <details>，
          不再出现「写着还有 N 条却点不开」的情况。 */}
      <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-700">
        {feed.length > 0 && (
          <div className="mb-2 space-y-1.5">
            {feed.length > 5 && (
              <details className="rounded-lg border border-slate-100 dark:border-slate-700">
                <summary className="cursor-pointer select-none rounded-lg bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-500 transition hover:text-blue-600 dark:bg-slate-700/60 dark:text-slate-400 dark:hover:text-blue-400">
                  还有 {feed.length - 5} 条更早的讨论（点击展开）
                </summary>
                <div className="space-y-1.5 px-1 pb-1 pt-1.5">
                  {feed.slice(0, -5).map(renderFeedItem)}
                </div>
              </details>
            )}
            {feed.slice(-5).map(renderFeedItem)}
          </div>
        )}
        <form action={addCommentAction} className="flex gap-1">
          <input type="hidden" name="taskId" value={task.id} />
          <input
            name="content"
            required
            placeholder="发表讨论..."
            maxLength={500}
            className="flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="shrink-0 rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
          >
            发送
          </button>
        </form>
      </div>
    </div>
  );
}
