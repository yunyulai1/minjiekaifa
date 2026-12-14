"use client";

import { useRef, useState } from "react";
import type { HeatCell, HeatmapData } from "@/lib/heatmap";

/** 活动热力图（GitHub 贡献墙风格，纯 div 网格）
 *  格子颜色按当天「完成任务加权点数 + 上传文件 + 评论」的多少分级，
 *  鼠标悬停显示当天明细。 */
const LEVEL_CLS = [
  "bg-slate-100 dark:bg-slate-800/70",
  "bg-emerald-200 dark:bg-emerald-900/60",
  "bg-emerald-300 dark:bg-emerald-700",
  "bg-emerald-500 dark:bg-emerald-500",
  "bg-emerald-600 dark:bg-emerald-400",
];

function levelOf(score: number): number {
  if (score <= 0) return 0;
  if (score <= 3) return 1;
  if (score <= 8) return 2;
  if (score <= 15) return 3;
  return 4;
}

/** 2026-11-23 → 11/23 */
function shortDate(date: string): string {
  return date.slice(5).replace("-", "/");
}

const WEEK_LABELS = ["一", "", "三", "", "五", "", "日"];

export default function ActivityHeatmap({ data }: { data: HeatmapData }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [tip, setTip] = useState<{ cell: HeatCell; x: number; y: number } | null>(null);

  function enter(e: React.MouseEvent<HTMLDivElement>, cell: HeatCell) {
    const el = e.currentTarget.getBoundingClientRect();
    const wrap = wrapRef.current?.getBoundingClientRect();
    if (!wrap) return;
    setTip({
      cell,
      x: Math.min(Math.max(el.left - wrap.left + el.width / 2, 58), wrap.width - 58),
      y: el.top - wrap.top,
    });
  }

  return (
    <div ref={wrapRef} className="relative mt-4 w-full">
      <div className="overflow-x-auto pb-1">
        <div className="mx-auto w-full min-w-[360px] max-w-[640px]">
          {/* 月份标签：与下方 13 列网格对齐 */}
          <div className="mb-1 flex gap-1.5 text-[10px] leading-none text-slate-400 dark:text-slate-500">
            <span className="w-4 shrink-0" />
            <div className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-1.5">
              {data.columns.map((_, i) => {
                const label = data.monthLabels.find((m) => m.index === i)?.label ?? "";
                return (
                  <span key={i} className="truncate">
                    {label}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex gap-1.5">
            {/* 星期标签 */}
            <div className="grid w-4 shrink-0 grid-rows-[repeat(7,minmax(0,1fr))] gap-1.5 text-[10px] leading-none text-slate-400 dark:text-slate-500">
              {WEEK_LABELS.map((label, i) => (
                <span key={i} className="flex items-center justify-end">
                  {label}
                </span>
              ))}
            </div>

            {/* 格子：按容器宽度自适应放大，鼠标悬停显示当天明细 */}
            <div className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col grid-rows-[repeat(7,minmax(0,1fr))] gap-1.5">
              {data.columns.flatMap((col, ci) =>
                col.map((cell, ri) =>
                  cell ? (
                    <div
                      key={cell.date}
                      onMouseEnter={(e) => enter(e, cell)}
                      onMouseLeave={() => setTip(null)}
                      title={`${shortDate(cell.date)}｜完成 ${cell.tasks} 个任务（${cell.weight} 点）· 文件 ${cell.files} · 评论 ${cell.comments}`}
                      className={`aspect-square w-full cursor-default rounded-md transition-transform hover:scale-110 hover:ring-1 hover:ring-emerald-500/60 ${
                        LEVEL_CLS[levelOf(cell.score)]
                      }`}
                    />
                  ) : (
                    <div key={`empty-${ci}-${ri}`} className="aspect-square w-full" />
                  )
                )
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 悬停明细 */}
      {tip && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-pop backdrop-blur dark:border-slate-700 dark:bg-slate-800/95"
          style={{ left: tip.x, top: tip.y - 6 }}
        >
          <div className="font-medium text-slate-700 dark:text-slate-200">{shortDate(tip.cell.date)}</div>
          {tip.cell.score === 0 ? (
            <div className="mt-0.5 whitespace-nowrap text-slate-400 dark:text-slate-500">这天没有活动</div>
          ) : (
            <div className="mt-0.5 space-y-0.5 whitespace-nowrap text-slate-500 dark:text-slate-400">
              {tip.cell.tasks > 0 && (
                <div>
                  完成 <b className="text-emerald-600 dark:text-emerald-400">{tip.cell.tasks}</b> 个任务
                  <span className="text-slate-400"> · {tip.cell.weight} 点</span>
                </div>
              )}
              {tip.cell.files > 0 && (
                <div>
                  上传 <b className="text-emerald-600 dark:text-emerald-400">{tip.cell.files}</b> 个文件
                </div>
              )}
              {tip.cell.comments > 0 && (
                <div>
                  评论 <b className="text-emerald-600 dark:text-emerald-400">{tip.cell.comments}</b> 条
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 图例 */}
      <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        少
        {LEVEL_CLS.map((cls, i) => (
          <span key={i} className={`h-4 w-4 rounded-[4px] ${cls}`} />
        ))}
        多
      </div>
    </div>
  );
}
