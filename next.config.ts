import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 数据库使用 Node 内置的 node:sqlite，无需额外配置
  // 文件上传（单文件 ≤20MB，支持一次多选；相册最多 9 张、单张 ≤10MB）需要放大
  // Server Actions 请求体限制（默认 1MB）。相册一批 9 张最多约 90MB，
  // 再加上 multipart 边界开销，200MB 能留足余量，避免批量上传被 413 直接打断。
  experimental: {
    serverActions: {
      bodySizeLimit: "200mb",
    },
    // 按空闲内存自动减少编译 worker 数：内存吃紧时避免子进程一启动就 OOM 崩溃
    // （就是"Jest worker encountered 2 child process exceptions"红屏报错的来源）
    memoryBasedWorkersCount: true,
  },
};

export default nextConfig;
