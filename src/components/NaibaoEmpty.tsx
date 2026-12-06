import Image from "next/image";
import Link from "next/link";

/** 奶包版空状态（V17）：空的不只是一个框，还能有个说话的角色。
 *  用于工作台的「待办提醒」「最近 @ 我」等空列表。 */
export default function NaibaoEmpty({
  text,
  actionLabel,
  actionHref,
}: {
  text: string;
  actionLabel?: string;
  actionHref?: string;
}) {
  return (
    <div className="mt-3 flex items-center gap-3 rounded-xl border border-amber-100 bg-gradient-to-br from-amber-50/90 to-white px-3 py-3 dark:border-amber-500/10 dark:from-slate-800/70 dark:to-slate-900">
      <Image
        src="/naibao.png"
        alt="奶包"
        width={44}
        height={44}
        className="shrink-0 rounded-full ring-2 ring-amber-200/70 dark:ring-amber-400/30"
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-300">
          {text}
        </p>
        {actionLabel && actionHref && (
          <Link
            href={actionHref}
            className="mt-1 inline-block text-xs font-medium text-amber-600 hover:underline dark:text-amber-400"
          >
            {actionLabel} →
          </Link>
        )}
      </div>
    </div>
  );
}
