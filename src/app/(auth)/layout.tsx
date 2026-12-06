import Icon from "@/components/Icon";

/** 登录/注册共享布局（V5 改版，V9 视觉升级）：
 *  深蓝渐变背景 + 光斑装饰，左栏平台介绍（移动端隐藏），右栏登录/注册卡片 */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const features = [
    { icon: "kanban" as const, title: "任务看板", desc: "分配负责人，标注难度与紧急度，团队进度一目了然" },
    { icon: "folder" as const, title: "团队文件库", desc: "按项目归档，批量上传，同名文件自动改名" },
    { icon: "message-circle" as const, title: "实时聊天室", desc: "消息秒级推送，@ 提及队友及时知会" },
    { icon: "bell" as const, title: "通知中心", desc: "截止提醒 + 已读未读红点，不再错过进度" },
  ];

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-900 p-4">
      {/* 装饰光斑 */}
      <span className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
      <span className="pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-violet-500/20 blur-3xl" />
      <span className="pointer-events-none absolute left-1/3 top-1/2 h-64 w-64 rounded-full bg-cyan-400/10 blur-3xl" />

      <div className="relative grid w-full max-w-4xl items-center gap-10 md:grid-cols-2">
        {/* ---------- 平台介绍 ---------- */}
        <aside className="hidden text-white md:block">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-400 via-indigo-400 to-violet-400 text-2xl font-bold shadow-pop backdrop-blur">
              队
            </span>
            <div>
              <h1 className="text-3xl font-bold tracking-wide">你说的队</h1>
              <p className="mt-0.5 text-sm text-blue-200">高校小组协作平台</p>
            </div>
          </div>

          <p className="mt-6 text-lg font-medium leading-relaxed text-white/95">
            任务分配、文件共享、实时聊天、截止提醒——
            小组作业需要的一切，都在一个平台上。
          </p>

          <ul className="mt-6 space-y-3 text-sm text-blue-100">
            {features.map((f) => (
              <li key={f.title} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 backdrop-blur">
                  <Icon name={f.icon} className="h-4 w-4 text-blue-200" />
                </span>
                <span>
                  <b className="font-semibold text-white">{f.title}</b>
                  ：{f.desc}
                </span>
              </li>
            ))}
          </ul>
        </aside>

        {/* ---------- 登录/注册卡片 ---------- */}
        <div className="w-full max-w-md justify-self-center md:justify-self-end">
          {children}
        </div>
      </div>
    </div>
  );
}
