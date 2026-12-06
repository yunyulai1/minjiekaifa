import Link from "next/link";
import { createTeamAction } from "@/lib/actions";

export default async function NewTeamPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <div className="mx-auto max-w-lg">
      <Link
        href="/teams"
        className="text-sm text-slate-500 hover:text-blue-600 dark:text-slate-400"
      >
        ← 返回我的团队
      </Link>

      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-8 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">创建团队</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          创建后你会自动成为团队管理员，可邀请成员加入
        </p>

        {error && (
          <div className="mt-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600 dark:bg-red-900/30 dark:text-red-300">
            {error}
          </div>
        )}

        <form action={createTeamAction} className="mt-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              团队名称
            </label>
            <input
              name="name"
              type="text"
              required
              minLength={2}
              maxLength={20}
              placeholder="例如：你说的队"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-blue-900"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 py-2.5 font-medium text-white shadow-card transition hover:from-blue-700 hover:to-indigo-700"
          >
            创建团队
          </button>
        </form>
      </div>
    </div>
  );
}
