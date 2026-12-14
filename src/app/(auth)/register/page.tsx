import Link from "next/link";
import { redirect } from "next/navigation";
import { registerAction } from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  // 已登录用户直接回工作台，不再允许重复注册/切号
  const current = await getCurrentUser();
  if (current) redirect("/dashboard");
  const { error } = await searchParams;

  return (
    <div className="animate-fade-in-up rounded-2xl bg-white/95 p-8 shadow-pop backdrop-blur">
      <h1 className="text-2xl font-bold text-slate-800">注册账号</h1>
      <p className="mt-1 text-sm text-slate-500">创建你的账号，加入或组建团队</p>

      {error && (
        <div className="mt-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">
          {error}
        </div>
      )}

      <form action={registerAction} className="mt-6 space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700">
            昵称
          </label>
          <input
            name="name"
            type="text"
            required
            placeholder="你的称呼（如：小王）"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">
            邮箱
          </label>
          <input
            name="email"
            type="email"
            required
            placeholder="you@example.com"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">
            密码
          </label>
          <input
            name="password"
            type="password"
            required
            minLength={6}
            placeholder="至少 6 位"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
          />
        </div>
        <button
          type="submit"
          className="w-full rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 py-2.5 font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700 hover:shadow-card-hover"
        >
          注册并登录
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-slate-500">
        已有账号？{" "}
        <Link href="/login" className="font-medium text-blue-600 hover:underline">
          去登录
        </Link>
      </p>
    </div>
  );
}
