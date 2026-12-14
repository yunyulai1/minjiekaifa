// SQLite 连接：使用 Node 22 内置的 node:sqlite（零依赖，无需编译原生模块）
// 开发模式下 Next.js 会热重载模块，用全局变量避免重复创建连接
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import { initDb } from "./init";

// 支持 DB_PATH 环境变量指定库路径（smoke 测试用它切独立测试库，避免污染正式数据）
const dataDir = path.join(process.cwd(), "data");
const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(dataDir, "app.db");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const globalForDb = globalThis as unknown as {
  db?: DatabaseSync;
  dbPath?: string;
};

export const db: DatabaseSync =
  globalForDb.db && globalForDb.dbPath === dbPath
    ? globalForDb.db
    : new DatabaseSync(dbPath);

if (process.env.NODE_ENV !== "production") {
  globalForDb.db = db;
  globalForDb.dbPath = dbPath;
}

// 并发写锁（如 build 时多 worker 同时 initDb）等待最多 5 秒，而不是立即报 database is locked
db.exec("PRAGMA busy_timeout = 5000;");
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

// 启动即建表（幂等）
initDb(db);

/* ---------- 类型安全的查询包装 ----------
   node:sqlite 的 get/all 返回 Record<string, SQLOutputValue>，
   这里包装成泛型函数，让业务代码直接用自定义类型断言。 */

export function get<T>(sql: string, ...params: unknown[]): T | undefined {
  return db.prepare(sql).get(...(params as never[])) as T | undefined;
}

export function all<T>(sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...(params as never[])) as T[];
}

export function run(sql: string, ...params: unknown[]) {
  return db.prepare(sql).run(...(params as never[]));
}

export default db;
