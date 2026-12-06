"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";

/** 顶栏右上角的 深色/浅色 切换按钮（V9：emoji 换成 SVG 图标） */
export default function ThemeToggle() {
  const [dark, setDark] = useState(false);

  // 读 localStorage 初始化（避免首屏闪烁由 layout 里的内联脚本兜底）
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
  }

  return (
    <button
      type="button"
      onClick={toggle}
      title={dark ? "切换到浅色模式" : "切换到深色模式"}
      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-card transition hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:border-indigo-500/60 dark:hover:text-indigo-300"
    >
      <Icon name={dark ? "sun" : "moon"} className="h-4 w-4" />
    </button>
  );
}
