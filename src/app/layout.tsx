import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "你说的队 · 团队项目协作平台",
  description: "服务团队项目，进度与分工一目了然",
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="min-h-screen bg-slate-50 text-slate-800 antialiased">
        {/* 首屏前先读 localStorage 应用深色主题，避免闪白。
            用 next/script 而不是裸 <script> 标签：裸标签会被 React 报 #323，
            且脚本在 <html> 上加的 dark 类会触发 hydration 类名不匹配（由上面的 suppressHydrationWarning 兜住）。 */}
        <Script id="theme-init" strategy="beforeInteractive">{`try{if(localStorage.getItem('theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`}</Script>
        {children}
      </body>
    </html>
  );
}
