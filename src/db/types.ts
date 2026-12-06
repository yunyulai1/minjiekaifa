// 数据库类型定义：所有表的行结构，方便全项目复用

export type Role = "admin" | "member";
export type TaskStatus = "todo" | "doing" | "review" | "done";
export type TaskPriority = "low" | "medium" | "high"; // V2 起 UI 不再使用，保留兼容

export interface UserRow {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  createdAt: string;
  /** V5：上次查看通知中心的时间（UTC），null = 从未查看 */
  notifSeenAt: string | null;
}

export interface SessionRow {
  id: string;
  userId: string;
  expiresAt: string;
  createdAt: string;
}

export interface TeamRow {
  id: string;
  name: string;
  inviteCode: string;
  /** V19 团队头像：data/team-avatars 下的文件名；没设置就是空的（显示首字色块） */
  avatarPath?: string | null;
  /** 上传时间戳，拼在图片 URL 上做缓存击穿 */
  avatarVersion?: string | null;
  createdAt: string;
}

export interface TeamMemberRow {
  id: string;
  teamId: string;
  userId: string;
  role: Role;
  createdAt: string;
  /** V5：用户在该团队最后阅读讨论消息的时间（UTC），null = 从未阅读 */
  lastReadAt: string | null;
}

export interface ProjectRow {
  id: string;
  teamId: string;
  name: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
}

export interface TaskRow {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  /** @deprecated V2 起改由 task_assignees 多对多表维护，此列保留仅为兼容旧库 */
  assigneeId: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  /** V2：难度星级 1~5，权重 = difficulty + urgency */
  difficulty: number;
  /** V2：紧急度星级 1~5 */
  urgency: number;
  createdAt: string;
  updatedAt: string;
}

// 页面上展示任务时附带负责人姓名（旧版单负责人，保留兼容）
export interface TaskWithAssignee extends TaskRow {
  assigneeName: string | null;
}

// V2：任务附多负责人列表
export interface Assignee {
  id: string;
  name: string;
}

export interface TaskWithAssignees extends TaskRow {
  assignees: Assignee[];
}

/* ---------------- V7：任务依赖 ---------------- */

/** 前置任务（看板卡片展示依赖关系用：标题 + 完成状态） */
export interface TaskPrerequisite {
  id: string;
  title: string;
  status: TaskStatus;
}

/** 看板任务：附负责人与前置任务列表 */
export interface TaskWithLinks extends TaskWithAssignees {
  prerequisites: TaskPrerequisite[];
}

export interface CommentRow {
  id: string;
  taskId: string;
  userId: string;
  content: string;
  createdAt: string;
}

// 页面上展示评论时附带评论人姓名
export interface CommentWithUser extends CommentRow {
  userName: string;
}

/* ---------------- V2 新增 ---------------- */

export interface FileRow {
  id: string;
  projectId: string;
  name: string;
  storedName: string;
  mime: string | null;
  size: number;
  uploaderId: string;
  taskId: string | null;
  /** V10：所属提交轮次（提交审核上传的文件），普通上传为 null */
  submissionId: string | null;
  createdAt: string;
}

// 文件库展示：附上传人姓名与关联任务标题
export interface FileWithMeta extends FileRow {
  uploaderName: string | null;
  taskTitle: string | null;
  /** V10：提交轮次（第 N 轮提交），非提交文件为 null */
  submissionRound: number | null;
}

export interface TeamMessageRow {
  id: string;
  teamId: string;
  userId: string;
  content: string;
  createdAt: string;
  /** V7：可选关联的任务（讨论 ↔ 任务对接） */
  taskId: string | null;
  /** V8：撤回时间（软删除留痕，非空 = 已撤回，内容显示占位） */
  withdrawnAt: string | null;
}

// 讨论大厅展示：附发言人姓名与关联任务（标题 + 所属项目，渲染 #任务名 徽章跳转用）
export interface TeamMessageWithUser extends TeamMessageRow {
  userName: string;
  taskTitle: string | null;
  taskProjectId: string | null;
  /** V8：已读回执——团队里已读此消息的人数（last_read_at ≥ 消息时间） */
  readCount: number;
  /** V8：当前用户能否撤回（自己发的、未撤回、2 分钟内，由查询按 userId 计算） */
  canWithdraw: boolean;
}

/* ---------------- V7：任务事件 + 合并讨论流 ---------------- */

/** 任务事件（落库通知，如"任务解锁"） */
export interface TaskEventRow {
  id: string;
  taskId: string;
  userId: string;
  kind: string;
  createdAt: string;
}

/* ---------------- V10：任务提交流转 ---------------- */

export type SubmissionStatus = "pending" | "approved" | "rejected" | "superseded";

export interface SubmissionRow {
  id: string;
  taskId: string;
  submitterId: string;
  /** 第几轮提交（同一任务从 1 递增） */
  round: number;
  note: string | null;
  status: SubmissionStatus;
  reviewerId: string | null;
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

/** 提交轮次附带的文件（展示用，可下载） */
export interface SubmissionFile {
  id: string;
  name: string;
  size: number;
}

/** 看板卡片提交时间线条目：一轮提交 + 提交人/审核人姓名 + 该轮文件 */
export interface SubmissionWithMeta extends SubmissionRow {
  submitterName: string;
  reviewerName: string | null;
  files: SubmissionFile[];
}

/** 通知中心"提交与审核"条目 */
export interface ReviewEventItem {
  eventId: string;
  kind: "submitted" | "approved" | "rejected";
  taskId: string;
  title: string;
  projectId: string;
  projectName: string;
  /** kind=submitted：本轮提交人；其余：审核人 */
  actorName: string | null;
  /** kind=rejected：打回意见（来自最新一次对应审核） */
  reviewNote: string | null;
  createdAt: string;
}

/* ---------------- V11：组织管理（入队/退队审批 + 改名/解散） ---------------- */

export type JoinRequestKind = "join" | "leave";
export type JoinRequestStatus = "pending" | "approved" | "rejected";

export interface JoinRequestRow {
  id: string;
  teamId: string;
  userId: string;
  kind: JoinRequestKind;
  status: JoinRequestStatus;
  reviewerId: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

/** 成员页待审核申请条目（附申请人姓名） */
export interface PendingRequestItem extends JoinRequestRow {
  requesterName: string;
}

/** 通知中心/铃铛用：我作为管理员的团队里的待审核申请（附团队名与申请人） */
export interface AdminRequestItem extends JoinRequestRow {
  requesterName: string;
  teamName: string;
}

/** 我的团队页展示：我发出的申请（附团队名） */
export interface MyRequestItem extends JoinRequestRow {
  teamName: string;
}

/** 通知中心"任务解锁"列表项 */
export interface UnblockedItem {
  eventId: string;
  taskId: string;
  title: string;
  projectId: string;
  projectName: string;
  createdAt: string;
}

/** 任务卡片合并讨论流条目：任务内评论 或 团队聊天关联消息（按时间混排） */
export interface TaskFeedItem {
  source: "comment" | "chat";
  id: string;
  userName: string;
  content: string;
  createdAt: string;
  /** 仅团队聊天关联消息有值（看板按任务分组用） */
  taskId?: string;
  /** V8：仅团队聊天消息有值（已撤回的关联消息在卡片显示撤回占位） */
  withdrawnAt?: string | null;
}

// 铃铛提醒项（截止提醒）
export interface ReminderItem {
  taskId: string;
  title: string;
  dueDate: string;
  projectId: string;
  projectName: string;
  /** V5：任务最后更新时间（未读截止提醒的判断基准：任务新建/改动即算新提醒） */
  taskUpdatedAt: string;
}

// 贡献度（只传百分比，不传权重数字——隐藏评分的核心约束）
export interface Contribution {
  userId: string;
  name: string;
  percent: number;
}

/* ---------------- V3：个人工作台 ---------------- */

// 个人工作台：我负责的任务（跨团队跨项目，附项目/团队名）
export interface MyTaskItem extends TaskWithAssignees {
  projectName: string;
  teamName: string;
}

// 个人工作台：最近 @ 我的消息
export interface MentionItem {
  messageId: string;
  content: string;
  createdAt: string;
  userName: string;
  teamId: string;
  teamName: string;
}

// 个人工作台：我参与的项目（附团队名与任务数）
export interface MyProjectItem extends ProjectRow {
  teamName: string;
  taskCount: number;
}

/* ---------------- V5：个人文件库 ---------------- */

// 个人文件库：我所在团队所有项目的文件（附项目/团队名）
export interface MyFileItem extends FileWithMeta {
  projectName: string;
  teamId: string;
  teamName: string;
}
