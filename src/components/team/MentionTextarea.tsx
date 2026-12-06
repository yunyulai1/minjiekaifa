"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import type { MentionUser } from "@/lib/mentions";
import UserAvatar from "@/components/UserAvatar";

/**
 * 讨论输入框（客户端组件）：输入 @ 自动弹出成员下拉，支持搜索过滤、
 * 键盘（↑↓ 选择 / Enter 确认 / Esc 关闭）与鼠标点选，选中后插入 "@名字 "。
 * 插入的仍是纯文本，服务端解析逻辑不变。
 */
export default function MentionTextarea({
  name,
  members,
  placeholder,
  maxLength,
}: {
  name: string;
  members: MentionUser[];
  placeholder?: string;
  maxLength?: number;
}) {
  const [value, setValue] = useState("");
  // 通过下拉选中的成员 ID：一并提交给服务端。昵称可以重名，纯文本 @名字
  // 无法区分「张伟 A / 张伟 B」，必须带上精确的用户 ID 才能把通知发对人。
  const [selectedMentionIds, setSelectedMentionIds] = useState<string[]>([]);
  // 当前 @ 提及状态：null 表示未在输入 @ 名字；atIndex 是 @ 在全文中的位置
  const [mention, setMention] = useState<{ atIndex: number; keyword: string } | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  // 中文输入法组合期间（拼音未上屏）不检测 @，避免下拉乱弹
  const composingRef = useRef(false);

  const filtered = mention
    ? members.filter((m) => m.name.toLowerCase().includes(mention.keyword.toLowerCase()))
    : [];

  // 点击下拉以外的区域关闭下拉
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setMention(null);
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  // 表单提交完成后再清空输入框：不能在 submit 事件里同步清空，
  // 否则 React 序列化 FormData 时内容已经没了。用 useFormStatus 观察 pending 结束。
  const { pending } = useFormStatus();
  const wasPendingRef = useRef(false);
  useEffect(() => {
    if (wasPendingRef.current && !pending) {
      setValue("");
      setSelectedMentionIds([]);
      setMention(null);
    }
    wasPendingRef.current = pending;
  }, [pending]);

  /** 根据当前文本与光标位置更新 @ 候选（handleChange 与 IME compositionend 共用） */
  function detectMention(v: string, pos: number) {
    const before = v.slice(0, pos);
    const at = before.lastIndexOf("@");
    const prev = at > 0 ? before[at - 1] : "";
    const kw = before.slice(at + 1);
    // prev 是字母/数字/@（如邮箱 a@b）时不算提及
    if (at !== -1 && !/[\w@]/.test(prev) && !/\s/.test(kw)) {
      setMention({ atIndex: at, keyword: kw });
      setActiveIdx(0);
    } else {
      setMention(null);
    }
  }

  /** 选中成员：把 @关键字 替换成 "@名字 "，光标落到插入文字之后 */
  function selectMember(m: MentionUser) {
    if (!mention) return;
    const ta = taRef.current;
    const caret = ta?.selectionStart ?? mention.atIndex + mention.keyword.length + 1;
    const insert = `@${m.name} `;
    setValue(value.slice(0, mention.atIndex) + insert + value.slice(caret));
    setSelectedMentionIds((prev) => (prev.includes(m.id) ? prev : [...prev, m.id]));
    setMention(null);
    requestAnimationFrame(() => {
      if (!ta) return;
      ta.focus();
      const pos = mention.atIndex + insert.length;
      ta.setSelectionRange(pos, pos);
    });
  }

  /** 文本被修改后，丢弃那些 @名字 已经不在正文里的成员 ID（避免残留通知） */
  function pruneMentionIds(text: string) {
    setSelectedMentionIds((prev) =>
      prev.filter((id) => {
        const m = members.find((x) => x.id === id);
        return m ? text.includes(`@${m.name}`) : false;
      })
    );
  }

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value;
    setValue(v);
    pruneMentionIds(v);
    if (composingRef.current) return;
    // 取光标前文本里最近一个 @：@ 之后到光标之间没有空白才算正在提及
    detectMention(v, e.target.selectionStart ?? v.length);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!mention || filtered.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) =>
        e.key === "ArrowDown" ? (i + 1) % filtered.length : (i - 1 + filtered.length) % filtered.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      selectMember(filtered[Math.min(activeIdx, filtered.length - 1)]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setMention(null);
    }
  }

  const active = Math.min(activeIdx, Math.max(filtered.length - 1, 0));

  // 同一个名字出现多次时，下拉里补邮箱帮助区分，避免用户分不清选的是谁
  const duplicateNames = new Set(
    members
      .filter((m, i) => members.some((x, j) => j !== i && x.name === m.name))
      .map((m) => m.name)
  );

  return (
    <div ref={wrapRef} className="relative">
      {/* 通过下拉选中的精确成员 ID（昵称重名时靠它区分） */}
      {selectedMentionIds.map((id) => (
        <input key={id} type="hidden" name="mentionIds" value={id} />
      ))}
      <textarea
        ref={taRef}
        name={name}
        required
        rows={2}
        maxLength={maxLength}
        placeholder={placeholder}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onCompositionStart={() => (composingRef.current = true)}
        onCompositionEnd={(e) => {
          composingRef.current = false;
          // 中文输入法选词确认后补一次检测：否则 @ 候选词要等下一个人工输入才更新
          const ta = e.currentTarget;
          detectMention(ta.value, ta.selectionStart ?? ta.value.length);
        }}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-indigo-900/60"
      />

      {mention && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop dark:border-slate-700 dark:bg-slate-800">
          <input
            value={mention.keyword}
            onChange={(e) => {
              setMention({ ...mention, keyword: e.target.value });
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              // 搜索框里的回车必须用于「选中成员」，不能触发表单提交，
              // 否则会把“讨论一下 @”整句直接发出去、人也没 @ 到。
              if (e.key === "Enter") {
                e.preventDefault();
                const m = filtered[Math.min(activeIdx, filtered.length - 1)];
                if (m) selectMember(m);
              } else if (e.key === "Escape") {
                e.preventDefault();
                setMention(null);
                taRef.current?.focus();
              } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) =>
                  e.key === "ArrowDown"
                    ? (i + 1) % Math.max(filtered.length, 1)
                    : (i - 1 + Math.max(filtered.length, 1)) % Math.max(filtered.length, 1)
                );
              }
            }}
            placeholder="搜索成员…"
            className="w-full border-b border-slate-200 px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <ul className="max-h-48 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-sm text-slate-400 dark:text-slate-500">无匹配成员</li>
            ) : (
              filtered.map((m, i) => (
                <li key={m.id}>
                  <button
                    type="button"
                    // mousedown + preventDefault：先于 textarea 失焦完成选择，下拉不会因 blur 闪断
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectMember(m);
                    }}
                    onMouseEnter={() => setActiveIdx(i)}
                    className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${
                      i === active
                        ? "bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    <UserAvatar userId={m.id} name={m.name} size={24} />
                    <span className="flex min-w-0 flex-col items-start">
                      <span className="truncate">{m.name}</span>
                      {duplicateNames.has(m.name) && m.email && (
                        <span className="w-full truncate text-[10px] text-slate-400 dark:text-slate-500">
                          {m.email}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
