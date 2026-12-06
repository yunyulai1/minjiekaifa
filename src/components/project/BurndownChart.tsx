"use client";

import { useMemo, useRef, useState } from "react";
import type { BurndownData } from "@/lib/burndown";

/** 燃尽图（纯 SVG 手绘，零图表依赖）
 *  蓝线 = 每天结束时实际剩余的加权点数，灰虚线 = 理想燃尽节奏，
 *  红色竖线 = 今天；鼠标移到图上可查看当天数值。 */
const W = 760;
const H = 300;
const PAD = { l: 46, r: 16, t: 20, b: 34 };
const PLOT_W = W - PAD.l - PAD.r;
const PLOT_H = H - PAD.t - PAD.b;

/** 2026-11-23 → 11/23 */
function shortDate(date: string): string {
  return date.slice(5).replace("-", "/");
}

export default function BurndownChart({ data }: { data: BurndownData }) {
  const { points, totalWeight } = data;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  const n = points.length;
  const maxY = useMemo(() => {
    const peak = Math.max(totalWeight, ...points.map((p) => p.remaining ?? 0), 1);
    // 取 4 的倍数：Y 轴 4 等分后刻度都是整数（48 → 0/12/24/36/48）
    return Math.max(8, Math.ceil(peak / 4) * 4);
  }, [points, totalWeight]);

  const x = (i: number) => PAD.l + (n <= 1 ? PLOT_W / 2 : (i / (n - 1)) * PLOT_W);
  const y = (v: number) => PAD.t + (1 - Math.min(v, maxY) / maxY) * PLOT_H;
  const baseY = PAD.t + PLOT_H;

  // 实际线只画到今天（之后的日期尚未发生）
  const actual = points
    .map((p, i) => ({ p, i }))
    .filter((o): o is { p: (typeof points)[number]; i: number } => o.p.remaining !== null);
  const actualPath = actual
    .map((o, k) => `${k === 0 ? "M" : "L"}${x(o.i).toFixed(1)},${y(o.p.remaining!).toFixed(1)}`)
    .join(" ");
  const areaPath =
    actual.length > 1
      ? `${actualPath} L${x(actual[actual.length - 1].i).toFixed(1)},${baseY} L${x(
          actual[0].i
        ).toFixed(1)},${baseY} Z`
      : "";

  const idealPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.ideal).toFixed(1)}`)
    .join(" ");

  const todayIdx = actual.length ? actual[actual.length - 1].i : null;
  const xTicks = [...new Set([0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round(((n - 1) * 3) / 4), n - 1])];

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    const el = svgRef.current;
    if (!el || n <= 1) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const idx = Math.round(((relX - PAD.l) / PLOT_W) * (n - 1));
    const clamped = Math.min(n - 1, Math.max(0, idx));
    // 未来日期不展示（那里的实际值还没发生）
    if (todayIdx !== null && clamped > todayIdx) {
      setHover(todayIdx);
    } else {
      setHover(clamped);
    }
  }

  const hoverPoint = hover !== null ? points[hover] : null;
  const tooltipLeft = hover !== null ? Math.min(92, Math.max(8, (x(hover) / W) * 100)) : 0;

  return (
    <div className="relative mt-4">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full select-none"
        role="img"
        aria-label="项目燃尽图"
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
      >
        {/* 横向网格 + Y 轴刻度 */}
        {[0, 1, 2, 3, 4].map((k) => (
          <g key={k}>
            <line
              x1={PAD.l}
              x2={W - PAD.r}
              y1={y((maxY * k) / 4)}
              y2={y((maxY * k) / 4)}
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeWidth={1}
            />
            <text
              x={PAD.l - 8}
              y={y((maxY * k) / 4) + 4}
              textAnchor="end"
              fontSize={11}
              className="fill-slate-400 dark:fill-slate-500"
            >
              {Math.round((maxY * k) / 4)}
            </text>
          </g>
        ))}

        {/* 理想线 */}
        <path
          d={idealPath}
          fill="none"
          strokeDasharray="6 5"
          strokeWidth={1.6}
          className="stroke-slate-400/80 dark:stroke-slate-500"
        />

        {/* 实际线面积 + 折线 */}
        {areaPath && (
          <path d={areaPath} className="fill-indigo-500/10 dark:fill-indigo-400/10" />
        )}
        {actual.length > 1 && (
          <path
            d={actualPath}
            fill="none"
            strokeWidth={2.6}
            strokeLinejoin="round"
            className="stroke-indigo-500 dark:stroke-indigo-400"
          />
        )}
        {actual.length === 1 && (
          <circle
            cx={x(actual[0].i)}
            cy={y(actual[0].p.remaining!)}
            r={4}
            className="fill-indigo-500 dark:fill-indigo-400"
          />
        )}

        {/* 今天 */}
        {todayIdx !== null && (
          <g>
            <line
              x1={x(todayIdx)}
              x2={x(todayIdx)}
              y1={PAD.t}
              y2={baseY}
              strokeDasharray="3 4"
              strokeWidth={1.2}
              className="stroke-rose-400/80 dark:stroke-rose-500/80"
            />
            <text
              x={x(todayIdx)}
              y={PAD.t - 6}
              textAnchor={todayIdx >= n - 2 ? "end" : "middle"}
              dx={todayIdx >= n - 2 ? -2 : 0}
              fontSize={10.5}
              className="fill-rose-500 dark:fill-rose-400"
            >
              今天
            </text>
          </g>
        )}

        {/* 悬停高亮点 */}
        {hoverPoint && hoverPoint.remaining !== null && (
          <circle
            cx={x(hover!)}
            cy={y(hoverPoint.remaining)}
            r={4.5}
            strokeWidth={2}
            className="fill-white stroke-indigo-500 dark:fill-slate-900 dark:stroke-indigo-400"
          />
        )}

        {/* X 轴日期 */}
        {xTicks.map((i) => (
          <text
            key={i}
            x={x(i)}
            y={H - 10}
            textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
            fontSize={11}
            className="fill-slate-400 dark:fill-slate-500"
          >
            {shortDate(points[i].date)}
          </text>
        ))}
      </svg>

      {/* 悬停提示 */}
      {hoverPoint && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-pop backdrop-blur dark:border-slate-700 dark:bg-slate-800/95"
          style={{ left: `${tooltipLeft}%` }}
        >
          <div className="font-medium text-slate-700 dark:text-slate-200">{shortDate(hoverPoint.date)}</div>
          <div className="mt-0.5 whitespace-nowrap text-slate-500 dark:text-slate-400">
            实际剩余{" "}
            <b className="text-indigo-600 dark:text-indigo-400">
              {hoverPoint.remaining === null ? "—" : hoverPoint.remaining}
            </b>{" "}
            点
          </div>
          <div className="whitespace-nowrap text-slate-500 dark:text-slate-400">
            理想剩余 <b className="text-slate-700 dark:text-slate-200">{hoverPoint.ideal}</b> 点
          </div>
        </div>
      )}

      {/* 图例 */}
      <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-6 rounded bg-indigo-500 dark:bg-indigo-400" />
          实际剩余
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-6 rounded bg-slate-400 dark:bg-slate-500" style={{ opacity: 0.8 }} />
          理想燃尽
        </span>
        {data.sampledStep > 1 && <span>（每 {data.sampledStep} 天取一个点）</span>}
        {data.estimated && <span>※ 部分历史完成时间由任务更新时间推算</span>}
      </div>
    </div>
  );
}
