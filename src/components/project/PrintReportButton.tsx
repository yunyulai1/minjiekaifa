"use client";

/** 打印 / 另存为 PDF 按钮：调用浏览器原生打印，排版由页面里的 @media print 规则接管。
 *  不引入任何 PDF 库，任何电脑都能用（打印对话框里选「另存为 PDF」即可）。 */
export default function PrintReportButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white print:hidden"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z" strokeLinecap="round" />
      </svg>
      打印 / 另存为 PDF
    </button>
  );
}
