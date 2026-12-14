"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** 进入站点时的开场加载动画（V21）。
 *
 *  行为：整页加载后先盖一层深色遮罩，中央是转圈 + 品牌字；
 *  片头视频（/media/intro.mp4，6 秒、已裁掉右下角水印、2 倍速）就绪后淡入播放，
 *  播完自己淡出露出页面。视频加载失败或迟迟不就绪时退回纯 CSS 动画，不会一直挡着。
 *  用户可以按“跳过”或 Esc 提前进去。 */
const FADE_MS = 700;

export default function IntroSplash() {
  const [gone, setGone] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const doneRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    try {
      // 会话级 Cookie：刷新/重新打开页面不再重播片头
      document.cookie = "intro_seen=1; path=/; SameSite=Lax";
    } catch {
      /* 浏览器禁用 Cookie 时忽略，仍可手动跳过 */
    }
    setLeaving(true);
    window.setTimeout(() => setGone(true), FADE_MS);
  }, []);

  // 片头一开始播放就记下「本会话已看过」，即使中途刷新也不会再强制看一遍
  useEffect(() => {
    try {
      document.cookie = "intro_seen=1; path=/; SameSite=Lax";
    } catch {
      /* 忽略 */
    }
  }, []);

  // 自动播放（必须静音，浏览器才允许）+ 视频卡住时的兜底
  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      v.muted = true;
      const playing = v.play();
      if (playing && typeof playing.catch === "function") {
        playing.catch(() => setFailed(true));
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish]);

  // 2.6 秒还没起来 → 认定片头拿不到，换静态动画（已经起来了就不再误判）
  useEffect(() => {
    if (ready) return;
    const t = window.setTimeout(() => setFailed(true), 2600);
    return () => window.clearTimeout(t);
  }, [ready]);

  // 片头播放时长 6.07 秒；给了点余量，防止 ended 事件没触发时一直挡着
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(finish, 6900);
    return () => window.clearTimeout(t);
  }, [ready, finish]);

  // 退回静态动画后再停 2.4 秒，正常进站
  useEffect(() => {
    if (!failed) return;
    const t = window.setTimeout(finish, 2400);
    return () => window.clearTimeout(t);
  }, [failed, finish]);

  if (gone) return null;

  const showVideo = ready;

  return (
    <div
      className={`fixed inset-0 z-[90] overflow-hidden bg-[radial-gradient(ellipse_at_center,#0d1730_0%,#06080f_62%,#05070f_100%)] transition-opacity ease-out print:hidden ${
        leaving ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      {/* 舞台按片头画幅（1140×660）等比铺开，视频与底部遮罩都贴着同一块画幅，
          这样无论窗口是宽屏还是竖屏，遮水印的渐变都落在画面下缘。 */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className="relative overflow-hidden"
          style={{
            width: "min(100vw, calc(100vh * 1.7273))",
            aspectRatio: "1140 / 660",
          }}
        >
          <video
            ref={videoRef}
            src="/media/intro.mp4"
            muted
            playsInline
            preload="auto"
            onCanPlay={() => setReady(true)}
            onEnded={finish}
            onError={() => setFailed(true)}
            className={`h-full w-full object-cover transition-opacity duration-500 ${
              showVideo ? "opacity-100" : "opacity-0"
            }`}
          />

          {/* 底部渐黑：把片头右下角的水印压掉，同时让画面下缘自然收进页面底色 */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[18%] bg-gradient-to-t from-[#05070f] via-[#05070f]/75 to-transparent" />
        </div>
      </div>

      {/* 片头还没起来时的加载态 */}
      <div
        className={`absolute inset-0 flex flex-col items-center justify-center transition-opacity duration-500 ${
          showVideo ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <div className="relative h-24 w-24">
          <div className="intro-ring-outer absolute inset-0 rounded-full border border-blue-400/25" />
          <div className="intro-ring-inner absolute inset-[10px] rounded-full border border-violet-400/40" />
          <div className="intro-badge absolute inset-0 flex items-center justify-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-2xl font-bold text-white shadow-[0_0_44px_rgba(99,102,241,0.55)]">
              队
            </span>
          </div>
        </div>

        <p className="mt-6 text-lg font-bold tracking-[0.34em] text-slate-100">
          你说的队
        </p>
        <p className="mt-2 text-[11px] tracking-[0.24em] text-slate-400">
          团队项目协作平台
        </p>

        <div className="mt-7 h-1 w-40 overflow-hidden rounded-full bg-white/10">
          <div className="intro-sweep h-full w-1/2 rounded-full bg-gradient-to-r from-blue-500 to-violet-500" />
        </div>
        <div className="mt-4 flex gap-1.5">
          <span className="intro-dot h-1 w-1 rounded-full bg-slate-400" />
          <span className="intro-dot h-1 w-1 rounded-full bg-slate-400" />
          <span className="intro-dot h-1 w-1 rounded-full bg-slate-400" />
        </div>

        {failed && (
          <p className="mt-5 text-[11px] tracking-wide text-slate-500">
            片头没加载出来，正在进入…
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={finish}
        className="absolute right-5 top-5 z-10 rounded-full border border-white/30 bg-white/15 px-5 py-2.5 text-sm font-medium text-white shadow-card backdrop-blur transition hover:border-white/50 hover:bg-white/25 md:right-8 md:top-8"
      >
        跳过片头 ›
      </button>
    </div>
  );
}
