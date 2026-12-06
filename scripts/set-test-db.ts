// 测试库环境准备：必须在导入 src/db/db 之前执行
// （smoke.ts 第一行 import 本模块，ESM/CJS 均按 import 顺序执行，env 先于 db 模块生效）
import fs from "node:fs";
import path from "node:path";

const TEST_DB = path.resolve("data/test-smoke.db");
process.env.DB_PATH = TEST_DB;
// 主文件 + WAL/SHM 残留全部清掉，避免旧测试数据混入
for (const suffix of ["", "-wal", "-shm"]) {
  fs.rmSync(TEST_DB + suffix, { force: true });
}
