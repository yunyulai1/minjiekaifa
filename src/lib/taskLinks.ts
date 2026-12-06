// 任务依赖（V7）：task_links 的读取、校验与解锁事件落库
// 所有写操作先校验后落库；环检测用三色 DFS（任务量小，全图遍历即可）
import { randomUUID } from "node:crypto";
import { all, get, run } from "@/db/db";

export interface LinkPair {
  from: string;
  to: string;
}

/** 项目内全部依赖边；excludeToTaskId 用于"更新后图"（先移除该任务的旧出边再校验） */
function currentEdges(projectId: string, excludeToTaskId?: string): LinkPair[] {
  const rows = all<{ f: string; t: string }>(
    "SELECT from_task_id AS f, to_task_id AS t FROM task_links WHERE project_id = ?",
    projectId
  );
  return rows.filter((r) => r.t !== excludeToTaskId).map((r) => ({ from: r.f, to: r.t }));
}

/** 图上找环（三色 DFS）。有环返回环路径（如 [A, B, A]），无环返回 null */
export function findCycle(edges: LinkPair[]): string[] | null {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from)!.push(e.to);
  }
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  const path: string[] = [];

  const dfs = (node: string): string[] | null => {
    color.set(node, GRAY);
    path.push(node);
    for (const next of adj.get(node) ?? []) {
      const c = color.get(next) ?? WHITE;
      if (c === GRAY) {
        const start = path.indexOf(next);
        return [...path.slice(start), next];
      }
      if (c === WHITE) {
        const found = dfs(next);
        if (found) return found;
      }
    }
    path.pop();
    color.set(node, BLACK);
    return null;
  };

  for (const node of adj.keys()) {
    if ((color.get(node) ?? WHITE) === WHITE) {
      const found = dfs(node);
      if (found) return found;
    }
  }
  return null;
}

/** 清洗前置任务 ID：必须是同项目内的任务且不是任务自己（非法 ID 静默丢弃） */
export function sanitizePrereqIds(
  taskId: string,
  projectId: string,
  prereqIds: string[]
): string[] {
  const seen = new Set<string>();
  return prereqIds.filter((id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    if (id === taskId) return false;
    const row = get<{ id: string }>(
      "SELECT id FROM tasks WHERE id = ? AND project_id = ?",
      id,
      projectId
    );
    return row !== undefined;
  });
}

/** 只校验不落库：新前置集合 + 现有依赖边是否成环。
 *  返回 null = 合法；否则返回中文错误消息（可直接展示给用户） */
export function validatePrereqs(
  taskId: string,
  projectId: string,
  prereqIds: string[]
): string | null {
  const valid = sanitizePrereqIds(taskId, projectId, prereqIds);
  const edges = [
    ...currentEdges(projectId, taskId),
    ...valid.map((p) => ({ from: p, to: taskId })),
  ];
  const cycle = findCycle(edges);
  if (!cycle) return null;

  // 把环路径翻译成任务标题，方便用户看懂哪里绕圈了
  const titles = new Map<string, string>();
  for (const id of cycle) {
    const row = get<{ title: string }>("SELECT title FROM tasks WHERE id = ?", id);
    if (row) titles.set(id, row.title);
  }
  const chain = cycle.map((id) => titles.get(id) ?? "未知任务").join(" → ");
  return `无法保存：所选前置任务会形成循环依赖（${chain}），请调整后重试`;
}

/** 校验并重建任务的前置集合（先删后插，单连接内顺序执行）。
 *  返回 null = 成功；否则返回错误消息且不做任何修改。 */
export function setTaskPrereqs(
  taskId: string,
  projectId: string,
  prereqIds: string[]
): string | null {
  const error = validatePrereqs(taskId, projectId, prereqIds);
  if (error) return error;

  run("DELETE FROM task_links WHERE to_task_id = ?", taskId);
  for (const p of sanitizePrereqIds(taskId, projectId, prereqIds)) {
    run(
      "INSERT OR IGNORE INTO task_links (id, project_id, from_task_id, to_task_id) VALUES (?, ?, ?, ?)",
      randomUUID(),
      projectId,
      p,
      taskId
    );
  }
  return null;
}

/** 该任务尚未完成的前置任务标题列表（状态流转"已完成"前的拦截检查） */
export function getIncompletePrereqs(toTaskId: string): string[] {
  return (
    all<{ title: string }>(
      `SELECT t.title
       FROM task_links l
       JOIN tasks t ON t.id = l.from_task_id
       WHERE l.to_task_id = ? AND t.status != 'done'`,
      toTaskId
    ) ?? []
  ).map((r) => r.title);
}

/** 前置任务完成 → 给所有未完成后继任务的负责人发"任务解锁"事件。
 *  关键：只有「该后继任务的**全部**前置任务都已完成」时才通知，
 *  否则 A、B 都是 C 的前置，只完成 A 也会误报 C 已解锁。
 *  INSERT OR IGNORE + UNIQUE(task_id, user_id, kind) 保证重复触发幂等。
 *  返回本次落库的接收人数。 */
export function notifyUnblocked(fromTaskId: string): number {
  const receivers = all<{ toTaskId: string; userId: string }>(
    `SELECT t2.id AS toTaskId, ta.user_id AS userId
     FROM task_links l
     JOIN tasks t2 ON t2.id = l.to_task_id AND t2.status != 'done'
     JOIN task_assignees ta ON ta.task_id = t2.id
     WHERE l.from_task_id = ?
       AND NOT EXISTS (
         SELECT 1
         FROM task_links l2
         JOIN tasks pre ON pre.id = l2.from_task_id
         WHERE l2.to_task_id = t2.id AND pre.status != 'done'
       )`,
    fromTaskId
  );
  for (const r of receivers) {
    // 用 UPSERT 刷新时间：如果历史数据里已有早先的误报事件（只完成了一个前置就写入），
    // 真正解锁时要把时间刷成现在，才能重新变成未读，而不是被唯一索引静默忽略。
    run(
      `INSERT INTO task_events (id, task_id, user_id, kind)
       VALUES (?, ?, ?, 'unblocked')
       ON CONFLICT(task_id, user_id, kind) DO UPDATE SET created_at = datetime('now')`,
      randomUUID(),
      r.toTaskId,
      r.userId
    );
  }
  return receivers.length;
}
