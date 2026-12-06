// 文件落盘 + 入库的共享逻辑（V10 从 fileActions 抽出）：
// 文件库上传与任务提交审核共用同一套校验与存储规则。
// 注意：本文件不能加 "use server"——fileActions 与 submissionActions 都要以普通函数调用它。
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { run } from "@/db/db";
import { getProjectFileNames } from "./queries";
import { uniqueFileName } from "./format";
import { ALLOWED_UPLOAD_EXT, mimeForExtension } from "./mime";

const UPLOAD_DIR = path.join(process.cwd(), "data", "uploads");
const MAX_SIZE = 20 * 1024 * 1024; // 20MB
const ALLOWED_EXT = new Set(ALLOWED_UPLOAD_EXT);

export interface SavedFile {
  id: string;
  name: string;
  size: number;
  /** 磁盘文件名（UUID+扩展名），失败回滚时用来清理落盘文件 */
  storedName: string;
}

/** 回滚时丢弃一批已保存的文件（数据库行 + 磁盘文件），best-effort */
export function discardSavedFiles(files: SavedFile[]): void {
  for (const f of files) {
    try {
      fs.unlinkSync(path.join(UPLOAD_DIR, f.storedName));
    } catch {
      /* 文件不存在则忽略 */
    }
    try {
      run("DELETE FROM files WHERE id = ?", f.id);
    } catch {
      /* 忽略 */
    }
  }
}

/** 单文件校验：返回错误文案，通过返回 null。
 *  上传（文件库）与提交审核共用，保证两处规则完全一致。 */
export function validateUploadFile(file: File): string | null {
  if (file.size === 0) return `${file.name}：空文件`;
  if (file.size > MAX_SIZE) return `${file.name}：超过 20MB`;
  const ext = path.extname(file.name).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) return `${file.name}：不支持的类型`;
  return null;
}

/** 批量校验：返回所有错误（空数组 = 全部通过）。
 *  提交审核用它做「先校验、后落库」的前置检查，避免一批文件里有一个空文件时
 *  已经保存了部分文件、还把旧提交轮次错误地标记成 superseded。 */
export function validateUploadFiles(files: File[]): string[] {
  return files
    .map((f) => validateUploadFile(f))
    .filter((e): e is string => e !== null);
}

/** 校验并把一批文件写入磁盘 + files 表。
 *  - 同名自动改名（项目内唯一，登记进 usedNames 使同批文件互相不重名）
 *  - taskId：可选关联任务；submissionId：可选关联提交轮次（V10 提交流转）
 *  - 返回成功保存的文件与逐文件错误信息；调用方负责权限与页面跳转 */
export async function saveFilesToProject(opts: {
  projectId: string;
  userId: string;
  taskId: string | null;
  submissionId: string | null;
  files: File[];
}): Promise<{ saved: SavedFile[]; errors: string[] }> {
  const { projectId, userId, taskId, submissionId, files } = opts;

  // 项目内已有文件名（含已加序号的名字），重名时自动加 (1)(2)(3)
  const usedNames = new Set(
    getProjectFileNames(projectId).map((n) => n.toLowerCase())
  );
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  const saved: SavedFile[] = [];
  const errors: string[] = [];
  for (const file of files) {
    const error = validateUploadFile(file);
    if (error) {
      errors.push(error);
      continue;
    }
    const ext = path.extname(file.name).toLowerCase();
    // MIME 由服务端按扩展名决定，不采信客户端 File.type（防止伪造 image/svg+xml 等）
    const mime = mimeForExtension(ext) ?? "application/octet-stream";

    const displayName = uniqueFileName([...usedNames], file.name);
    usedNames.add(displayName.toLowerCase());

    // 磁盘名用 randomUUID + 白名单扩展名，不信任用户输入
    const storedName = `${randomUUID()}${ext}`;
    fs.writeFileSync(
      path.join(UPLOAD_DIR, storedName),
      Buffer.from(await file.arrayBuffer())
    );

    const id = randomUUID();
    run(
      `INSERT INTO files (id, project_id, name, stored_name, mime, size, uploader_id, task_id, submission_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      projectId,
      displayName,
      storedName,
      mime,
      file.size,
      userId,
      taskId,
      submissionId
    );
    saved.push({ id, name: displayName, size: file.size, storedName });
  }

  return { saved, errors };
}
