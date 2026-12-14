// 建表 SQL：应用启动时自动执行（幂等，重复执行无副作用）
// 注意：不 import db.ts，由调用方传入连接，避免循环依赖
import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

/** SQLite 的 ALTER TABLE ADD COLUMN 没有 IF NOT EXISTS，
 *  用 PRAGMA table_info 判断列是否存在后按需加列（幂等）。
 *  并发 initDb（build 多 worker 同时连同一个库）下另一连接可能刚加完同名列，
 *  duplicate column 视为成功，避免检查-执行的竞态。 */
function ensureColumn(db: DatabaseSync, table: string, ddl: string) {
  const cols = db
    .prepare(`PRAGMA table_info(${table})`)
    .all() as Array<{ name: string }>;
  const colName = ddl.trim().split(/\s+/)[0];
  if (!cols.some((c) => c.name === colName)) {
    try {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!msg.includes("duplicate column")) throw e;
    }
  }
}

/** V10 迁移：表重建（仅当旧 CHECK 约束缺少新取值时执行，幂等）。
 *  显式列名复制，不依赖物理列顺序（老库的 difficulty/urgency 是 ALTER 追加在末尾的）。
 *  注意（实测踩坑）：
 *  ① 本机 SQLite 版本里 foreign_keys=OFF 拦不住 RENAME 改写子表外键引用，
 *     必须配合 legacy_alter_table=ON 才能让子表外键继续指向原表名；
 *  ② 两个 PRAGMA 都不能在事务内修改，必须先改再 BEGIN；
 *  ③ BEGIN IMMEDIATE 串行化并发 initDb（build 多 worker 连同一库）：
 *     后到者等锁后重查 sqlite_master，发现已迁移则跳过。 */
function migrateV10(db: DatabaseSync) {
  const sqlOf = (table: string) =>
    (
      db
        .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`)
        .get(table) as { sql: string } | undefined
    )?.sql ?? "";

  db.exec("PRAGMA foreign_keys = OFF;");
  db.exec("PRAGMA legacy_alter_table = ON;");
  try {
    db.exec("BEGIN IMMEDIATE;");
    const needTasks = !sqlOf("tasks").includes("'review'");
    const needEvents = !sqlOf("task_events").includes("'submitted'");
    if (!needTasks && !needEvents) {
      db.exec("COMMIT;");
      return;
    }
    if (needTasks) {
      db.exec(`
        DROP TABLE IF EXISTS tasks_v10_old;
        ALTER TABLE tasks RENAME TO tasks_v10_old;
        CREATE TABLE tasks (
          id          TEXT PRIMARY KEY,
          project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          title       TEXT NOT NULL,
          description TEXT,
          assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
          status      TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'review', 'done')),
          priority    TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
          due_date    TEXT,
          difficulty  INTEGER NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5),
          urgency     INTEGER NOT NULL DEFAULT 1 CHECK (urgency BETWEEN 1 AND 5),
          created_at  TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO tasks (id, project_id, title, description, assignee_id, status,
                           priority, due_date, difficulty, urgency, created_at, updated_at)
          SELECT id, project_id, title, description, assignee_id, status,
                 priority, due_date, difficulty, urgency, created_at, updated_at
          FROM tasks_v10_old;
        DROP TABLE tasks_v10_old;
        CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
        CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id);
      `);
    }
    if (needEvents) {
      db.exec(`
        DROP TABLE IF EXISTS task_events_v10_old;
        ALTER TABLE task_events RENAME TO task_events_v10_old;
        CREATE TABLE task_events (
          id         TEXT PRIMARY KEY,
          task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
          user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          kind       TEXT NOT NULL CHECK (kind IN ('unblocked', 'submitted', 'approved', 'rejected')),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (task_id, user_id, kind)
        );
        INSERT INTO task_events (id, task_id, user_id, kind, created_at)
          SELECT id, task_id, user_id, kind, created_at FROM task_events_v10_old;
        DROP TABLE task_events_v10_old;
        CREATE INDEX IF NOT EXISTS idx_task_events_user ON task_events(user_id);
      `);
    }
    db.exec("COMMIT;");
  } catch (e) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      /* 事务可能未开启 */
    }
    throw e;
  } finally {
    db.exec("PRAGMA legacy_alter_table = OFF;");
    db.exec("PRAGMA foreign_keys = ON;");
  }
}

export function initDb(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name          TEXT NOT NULL,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teams (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      invite_code TEXT NOT NULL UNIQUE,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS team_members (
      id         TEXT PRIMARY KEY,
      team_id    TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role       TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (team_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS projects (
      id          TEXT PRIMARY KEY,
      team_id     TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      description TEXT,
      start_date  TEXT,
      end_date    TEXT,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id          TEXT PRIMARY KEY,
      project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title       TEXT NOT NULL,
      description TEXT,
      assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      status      TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'review', 'done')),
      priority    TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
      due_date    TEXT,
      difficulty  INTEGER NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5),
      urgency     INTEGER NOT NULL DEFAULT 1 CHECK (urgency BETWEEN 1 AND 5),
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS comments (
      id         TEXT PRIMARY KEY,
      task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content    TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_members_team ON team_members(team_id);
    CREATE INDEX IF NOT EXISTS idx_members_user ON team_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_projects_team ON projects(team_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id);
    CREATE INDEX IF NOT EXISTS idx_comments_task ON comments(task_id);

    -- 多人负责：任务-负责人多对多（V2，取代 tasks.assignee_id）
    CREATE TABLE IF NOT EXISTS task_assignees (
      id      TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (task_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_task_assignees_task ON task_assignees(task_id);
    CREATE INDEX IF NOT EXISTS idx_task_assignees_user ON task_assignees(user_id);

    -- 项目文件库（V2）
    CREATE TABLE IF NOT EXISTS files (
      id          TEXT PRIMARY KEY,
      project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,      -- 原始文件名（仅显示）
      stored_name TEXT NOT NULL,      -- 磁盘文件名：UUID + 清洗后的扩展名
      mime        TEXT,               -- file.type，下载时做 Content-Type
      size        INTEGER NOT NULL,   -- 字节数
      uploader_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      task_id     TEXT REFERENCES tasks(id) ON DELETE SET NULL, -- 可选关联任务
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_files_project ON files(project_id);
    CREATE INDEX IF NOT EXISTS idx_files_uploader ON files(uploader_id);
    CREATE INDEX IF NOT EXISTS idx_files_task ON files(task_id);

    -- 团队讨论大厅（V2）
    CREATE TABLE IF NOT EXISTS team_messages (
      id         TEXT PRIMARY KEY,
      team_id    TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content    TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_team ON team_messages(team_id);

    -- @提及落库（发消息时解析写入，铃铛计数靠它）
    CREATE TABLE IF NOT EXISTS message_mentions (
      id         TEXT PRIMARY KEY,
      message_id TEXT NOT NULL REFERENCES team_messages(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (message_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_mentions_user ON message_mentions(user_id);

    -- 任务依赖（V7）：from_task_id 完成是 to_task_id 完成的前置条件，多对多
    CREATE TABLE IF NOT EXISTS task_links (
      id           TEXT PRIMARY KEY,
      project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      from_task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      to_task_id   TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (from_task_id, to_task_id)
    );
    CREATE INDEX IF NOT EXISTS idx_task_links_from ON task_links(from_task_id);
    CREATE INDEX IF NOT EXISTS idx_task_links_to ON task_links(to_task_id);

    -- 任务事件通知（V7）：如"前置任务完成 → 后继任务解锁"，落库供通知中心展示
    -- UNIQUE(task_id, user_id, kind) 保证同一事件只发一次（幂等；V10 提交/审核事件复用
    --  该约束做 UPSERT 刷新时间，重新变未读）
    CREATE TABLE IF NOT EXISTS task_events (
      id         TEXT PRIMARY KEY,
      task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL CHECK (kind IN ('unblocked', 'submitted', 'approved', 'rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (task_id, user_id, kind)
    );
    CREATE INDEX IF NOT EXISTS idx_task_events_user ON task_events(user_id);

    -- 任务提交记录（V10 提交流转）：每一轮提交一条记录，旧轮次永久保留（可回溯）
    -- status：pending 待审核 / approved 已通过 / rejected 已打回 / superseded 已被新版本取代
    CREATE TABLE IF NOT EXISTS task_submissions (
      id           TEXT PRIMARY KEY,
      task_id      TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      submitter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      round        INTEGER NOT NULL,          -- 第几轮提交（同一任务从 1 递增）
      note         TEXT,                      -- 提交说明（可选）
      status       TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'approved', 'rejected', 'superseded')),
      reviewer_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
      review_note  TEXT,                      -- 审核意见（打回原因等）
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at  TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_submissions_task ON task_submissions(task_id);

    -- 入队/退队申请（V11 组织管理）：邀请码不再直接入队，成员进出都需管理员审批
    -- kind：join 申请加入 / leave 申请退出；UNIQUE(team_id, user_id, kind) 支持
    --   重复申请时把旧记录刷回 pending（UPSERT），保留审批历史
    CREATE TABLE IF NOT EXISTS join_requests (
      id          TEXT PRIMARY KEY,
      team_id     TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL CHECK (kind IN ('join', 'leave')),
      status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT,
      UNIQUE (team_id, user_id, kind)
    );
    CREATE INDEX IF NOT EXISTS idx_join_requests_team ON join_requests(team_id);
    CREATE INDEX IF NOT EXISTS idx_join_requests_user ON join_requests(user_id);

    -- V12 燃尽图：任务状态变更日志。
    -- 每次 status 流转（待办→进行中→待审核→已完成/打回）由下方触发器自动留痕，
    -- 燃尽图据此按天回放「某一天还剩多少加权工作量」；业务代码无需手工埋点。
    CREATE TABLE IF NOT EXISTS task_status_logs (
      id          TEXT PRIMARY KEY,
      task_id     TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      from_status TEXT,               -- 变更前状态（首次变更时可能为空）
      to_status   TEXT NOT NULL,      -- 变更后状态
      changed_at  TEXT NOT NULL DEFAULT (datetime('now')),
      weight      INTEGER,            -- 完成当时的权重快照（difficulty + urgency）
      assignee_ids TEXT               -- 完成当时的负责人快照（逗号分隔）
    );
    CREATE INDEX IF NOT EXISTS idx_status_logs_task ON task_status_logs(task_id, changed_at);

    -- V18 团队相册：团队成员共用的照片墙（开工照、白板、答辩现场等）。
    -- 只存图片：stored_name 是 data/gallery 下的 UUID 文件名，caption 是可选说明。
    CREATE TABLE IF NOT EXISTS team_photos (
      id          TEXT PRIMARY KEY,
      team_id     TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      uploader_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      caption     TEXT,
      stored_name TEXT NOT NULL,
      mime        TEXT NOT NULL,
      size        INTEGER NOT NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_photos_team ON team_photos(team_id, created_at);

    -- V20 个人日历：每人一份日程（开会、答辩、组会等），与任务截止日分开展示。
    -- date 存纯日期 YYYY-MM-DD（不做时区换算）；start_time/end_time 存 HH:MM，
    -- 两个都为空表示「全天」；color 是日程色标（blue/violet/emerald/amber）。
    CREATE TABLE IF NOT EXISTS calendar_events (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title       TEXT NOT NULL,
      note        TEXT,
      date        TEXT NOT NULL,
      start_time  TEXT,
      end_time    TEXT,
      color       TEXT NOT NULL DEFAULT 'blue',
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_calendar_user_date ON calendar_events(user_id, date);
  `);

  // V2 加列：难度/紧急度星级（1~5），权重 = 相加
  ensureColumn(
    db,
    "tasks",
    "difficulty INTEGER NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5)"
  );
  ensureColumn(
    db,
    "tasks",
    "urgency INTEGER NOT NULL DEFAULT 1 CHECK (urgency BETWEEN 1 AND 5)"
  );

  // V5 加列：已读未读（"最后查看时间"方案，不建提醒表）
  // users.notif_seen_at：上次查看通知中心的时间（@提及/截止提醒的未读判断基准）
  ensureColumn(db, "users", "notif_seen_at TEXT");
  // team_members.last_read_at：用户在该团队最后阅读讨论消息的时间（群聊未读红点基准）
  ensureColumn(db, "team_members", "last_read_at TEXT");

  // V7 加列：讨论消息可选关联任务（任务卡片汇总关联聊天，消息渲染 #任务名 徽章）
  ensureColumn(db, "team_messages", "task_id TEXT");

  // V8 加列：消息撤回（软删除留痕：撤回时间非空 = 已撤回，内容显示占位）
  ensureColumn(db, "team_messages", "withdrawn_at TEXT");

  // V10 加列：文件关联到提交轮次（提交审核上传的文件，文件库可标「第 N 轮提交」）
  ensureColumn(db, "files", "submission_id TEXT");

  // V16 加列：用户头像。avatar_path 存 data/avatars 下的文件名，
  // avatar_version 是上传时间戳，前端拼在 URL 上做缓存击穿（换头像立即生效）。
  ensureColumn(db, "users", "avatar_path TEXT");
  ensureColumn(db, "users", "avatar_version TEXT");

  // V19 加列：团队头像（口径与用户头像一致：库存文件名 + 版本号做缓存击穿，
  // 文件本身放 data/team-avatars/，库里不存二进制）
  ensureColumn(db, "teams", "avatar_path TEXT");
  ensureColumn(db, "teams", "avatar_version TEXT");

  // V23 加列：状态日志保存完成当时的权重/负责人快照，
  // 周报读取历史完成记录时不会被之后改星级/改负责人影响。
  ensureColumn(db, "task_status_logs", "weight INTEGER");
  ensureColumn(db, "task_status_logs", "assignee_ids TEXT");
  // 老数据补快照（只在有空缺时补一次，之后权重/负责人变化不会改到历史日志）
  const needSnapshot = db
    .prepare(
      `SELECT 1 FROM task_status_logs
       WHERE weight IS NULL OR (to_status = 'done' AND assignee_ids IS NULL)
       LIMIT 1`
    )
    .get();
  if (needSnapshot) {
    db.exec(`
      UPDATE task_status_logs
      SET weight = (SELECT t.difficulty + t.urgency FROM tasks t WHERE t.id = task_status_logs.task_id)
      WHERE weight IS NULL
        AND EXISTS (SELECT 1 FROM tasks t WHERE t.id = task_status_logs.task_id);
      UPDATE task_status_logs
      SET assignee_ids = (SELECT group_concat(ta.user_id, ',') FROM task_assignees ta WHERE ta.task_id = task_status_logs.task_id)
      WHERE assignee_ids IS NULL AND to_status = 'done';
    `);
  }

  // V10 迁移：旧库的 CHECK 约束缺新取值（tasks.status 无 'review'、
  // task_events.kind 无提交/审核事件），SQLite 无法改约束只能重建表。
  // 全程 PRAGMA foreign_keys=OFF：改名后子表外键仍指向原表名，重建完成后自动恢复。
  migrateV10(db);

  // V12：任务状态变更触发器（燃尽图的数据来源）。
  // 必须放在 migrateV10 之后——旧库重建 tasks 表时，绑在旧表上的触发器会被一并 DROP。
  // 之后任何改 status 的地方（拖看板、开始任务、提交审核、通过/打回）都会自动记录。
  // 注意：这里必须先 DROP 再 CREATE，不能用 CREATE TRIGGER IF NOT EXISTS。
  // 旧版本曾把错误列名（OLD.task_id）的触发器写进用户库，IF NOT EXISTS 会让它一直留着，
  // 导致所有状态更新都因触发器报错而回滚。每次启动重建，保证触发器与代码一致。
  db.exec(`
    DROP TRIGGER IF EXISTS trg_task_status_log;
    CREATE TRIGGER trg_task_status_log
    AFTER UPDATE OF status ON tasks
    WHEN OLD.status <> NEW.status
    BEGIN
      INSERT INTO task_status_logs (id, task_id, from_status, to_status, changed_at, weight, assignee_ids)
      VALUES (hex(randomblob(16)), OLD.id, OLD.status, NEW.status, datetime('now'),
              NEW.difficulty + NEW.urgency,
              (SELECT group_concat(user_id, ',') FROM task_assignees WHERE task_id = OLD.id));
    END;

    DROP TRIGGER IF EXISTS trg_task_status_log_insert;
    CREATE TRIGGER trg_task_status_log_insert
    AFTER INSERT ON tasks
    WHEN NEW.status = 'done'
    BEGIN
      INSERT INTO task_status_logs (id, task_id, from_status, to_status, changed_at, weight, assignee_ids)
      VALUES (hex(randomblob(16)), NEW.id, NULL, 'done', NEW.updated_at,
              NEW.difficulty + NEW.urgency,
              (SELECT group_concat(user_id, ',') FROM task_assignees WHERE task_id = NEW.id));
    END;
  `);

  // 一次性迁移：旧版单负责人 assignee_id → task_assignees
  // （INSERT OR IGNORE + UNIQUE 约束保证重复启动幂等）
  // 关键：只迁移「该用户现在仍是团队成员」的记录。否则成员退队后，
  // 每次启动都会被旧列重新写回负责人（退队清理失效）。
  const legacy = db
    .prepare(
      `SELECT t.id, t.assignee_id AS assigneeId
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       JOIN team_members m ON m.team_id = p.team_id AND m.user_id = t.assignee_id
       WHERE t.assignee_id IS NOT NULL`
    )
    .all() as Array<{ id: string; assigneeId: string }>;
  const insertAssignee = db.prepare(
    "INSERT OR IGNORE INTO task_assignees (id, task_id, user_id) VALUES (?, ?, ?)"
  );
  for (const row of legacy) {
    insertAssignee.run(randomUUID(), row.id, row.assigneeId);
  }
  // 迁移完清空弃用列，之后启动不会再用旧值复活已移除的负责人
  db.exec("UPDATE tasks SET assignee_id = NULL WHERE assignee_id IS NOT NULL");
}
