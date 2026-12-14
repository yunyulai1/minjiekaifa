import Link from "next/link";

/** 全局 404 页面：替换 Next.js 默认英文页，保留品牌与返回入口 */
export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 px-4 dark:from-slate-950 dark:via-slate-950 dark:to-indigo-950">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white/90 p-8 text-center shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-xl font-bold text-white shadow-card">
          队
        </span>
        <p className="mt-5 text-5xl font-black tracking-tight text-blue-600 dark:text-blue-400">404</p>
        <h1 className="mt-3 text-xl font-bold text-slate-800 dark:text-slate-100">
          这个页面不存在
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          链接可能写错了，或者这个团队/项目已经不存在、你没有访问权限。回到工作台继续你的项目吧。
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/dashboard"
            className="rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700"
          >
            返回工作台
          </Link>
          <Link
            href="/teams"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:text-slate-300"
          >
            我的团队
          </Link>
        </div>
        <p className="mt-5 text-xs text-slate-400 dark:text-slate-500">
          你说的队 · 团队项目协作平台
        </p>
      </div>
    </div>
  );
}
