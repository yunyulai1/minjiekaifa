"use client";

import { useRef, useState, type DragEvent } from "react";
import Icon from "@/components/Icon";

/** 相册上传的选照片区（V18 美化）：
 *  原生的 file 输入框在宽屏下会拉成一条很丑的长条，这里把它做成一块虚线卡片——
 *  点击整块卡片、或者直接把照片拖进来都能选；选完下面显示"已选 N 张 + 文件名"。
 *  真正的 input 仍是 name="photos" 的 multiple 文件框，只是透明铺在整个区域上，
 *  所以表单提交、必填校验都跟以前一样。 */
export default function PhotoDropzone({ name = "photos" }: { name?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [names, setNames] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  function syncNames() {
    const files = inputRef.current?.files;
    setNames(files ? Array.from(files).map((f) => f.name) : []);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer?.files;
    if (!dropped || !dropped.length || !inputRef.current) return;
    const dt = new DataTransfer();
    Array.from(dropped).forEach((f) => dt.items.add(f));
    inputRef.current.files = dt.files;
    syncNames();
  }

  return (
    <div
      className="group relative flex min-h-[164px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-5 py-6 text-center transition hover:border-blue-400 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-blue-500 dark:hover:bg-blue-900/10"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-blue-600 shadow-card ring-1 ring-slate-200/80 transition group-hover:scale-105 dark:bg-slate-900 dark:text-blue-300 dark:ring-slate-700">
        <Icon name="image" className="h-5 w-5" />
      </span>

      <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-200">
        {dragging ? "松手，照片就放进来" : "点这里选照片，或把照片拖进来"}
      </p>
      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
        可多选 · JPG / PNG / WebP / GIF · 单张 ≤10MB
      </p>

      <span className="mt-2 max-w-full truncate rounded-full bg-white px-3 py-1 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700">
        {names.length > 0 ? `已选 ${names.length} 张：${names.join("、")}` : "还没有选照片"}
      </span>

      {dragging && (
        <span className="pointer-events-none absolute inset-0 rounded-xl bg-blue-500/10 ring-2 ring-blue-400/60" />
      )}

      <input
        ref={inputRef}
        type="file"
        name={name}
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        required
        aria-label="选择要上传的照片"
        onChange={syncNames}
        className="absolute inset-0 cursor-pointer rounded-xl opacity-0"
      />
    </div>
  );
}
