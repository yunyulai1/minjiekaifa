"use client";

// 团队头像（V19）：结构和用户头像同一套——「首字色块垫底 + 图片覆盖」，
// 没头像时接口返回 1×1 透明 PNG，所以永远不会有「裂开的图片」；
// 完全不依赖 JS 是否已 hydrate。
// 管理员点一下头像就能换（选完图自动提交），有头像时右上角还有个「×」恢复默认。
import { useActionState, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { avatarClass } from "@/lib/colors";
import { updateTeamAvatarAction } from "@/lib/teamAdminActions";

interface Props {
  teamId: string;
  name: string;
  size?: number;
  /** 形状：默认圆角方形，列表页/头部都可以传 rounded-full */
  rounded?: string;
  /** 只有团队管理员可点（组件内部仍由 Server Action 兜底校验） */
  canEdit?: boolean;
  /** 当前是否已有自定义头像（决定要不要显示「恢复默认」） */
  hasAvatar?: boolean;
  className?: string;
}

export default function TeamAvatar({
  teamId,
  name,
  size = 40,
  rounded = "rounded-xl",
  canEdit = false,
  hasAvatar = false,
  className = "",
}: Props) {
  const [failed, setFailed] = useState(false);
  const [bust, setBust] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState(updateTeamAvatarAction, null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // 别处换了头像（比如另一个头像位）→ 强制重新拉图
  useEffect(() => {
    function onUpdated(e: Event) {
      const detail = (e as CustomEvent<{ teamId?: string }>).detail;
      if (detail?.teamId && detail.teamId !== teamId) return;
      setFailed(false);
      setBust(Date.now());
    }
    window.addEventListener("team-avatar:updated", onUpdated);
    return () => window.removeEventListener("team-avatar:updated", onUpdated);
  }, [teamId]);

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      setFailed(false);
      setBust(Date.now());
      window.dispatchEvent(new CustomEvent("team-avatar:updated", { detail: { teamId } }));
    }
    setNote(state.ok ? state.message ?? "已更新" : state.error ?? "保存失败");
    const timer = setTimeout(() => setNote(null), 2600);
    return () => clearTimeout(timer);
  }, [state, teamId]);

  const initial = name.slice(0, 1);
  const fontSize = Math.max(10, Math.round(size * 0.38));

  const visual = (
    <>
      <span
        className="flex h-full w-full items-center justify-center font-bold text-white"
        style={{ fontSize }}
      >
        {initial}
      </span>
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/team-avatar/${teamId}${bust ? `?v=${bust}` : ""}`}
          alt=""
          aria-label={`${name} 团队头像`}
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </>
  );

  if (!canEdit) {
    return (
      <span
        title={name}
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden shadow-card ${rounded} ${avatarClass(name)} ${className}`}
        style={{ width: size, height: size }}
      >
        {visual}
      </span>
    );
  }

  return (
    <div
      className={`group/avatar relative inline-block shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <form ref={formRef} action={formAction} className="contents">
        <input type="hidden" name="teamId" value={teamId} />

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          title="点击更换团队头像"
          className={`relative flex h-full w-full items-center justify-center overflow-hidden shadow-card ring-1 ring-black/5 transition hover:brightness-105 dark:ring-white/10 ${rounded} ${avatarClass(name)}`}
        >
          {visual}
          <span
            className={`pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-0.5 bg-slate-900/55 font-medium text-white opacity-0 transition group-hover/avatar:opacity-100 ${
              size >= 44 ? "py-1 text-[10px]" : "py-0.5 text-[9px]"
            }`}
          >
            <Icon name="camera" className={size >= 44 ? "h-3 w-3" : "h-2.5 w-2.5"} />
            换头像
          </span>
        </button>

        <input
          ref={fileRef}
          type="file"
          name="avatar"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={() => formRef.current?.requestSubmit()}
        />

        {hasAvatar && (
          <button
            type="submit"
            name="intent"
            value="remove"
            title="恢复默认头像"
            onClick={(e) => {
              if (!window.confirm("恢复成默认的首字头像？")) e.preventDefault();
            }}
            className="absolute -right-1 -top-1 hidden h-5 w-5 items-center justify-center rounded-full bg-white text-[11px] leading-none text-slate-400 shadow-card ring-1 ring-slate-200 transition hover:text-red-600 group-hover/avatar:flex dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-600"
          >
            ×
          </button>
        )}
      </form>

      {pending && (
        <span
          className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/60 text-[10px] font-medium text-white ${rounded}`}
        >
          保存中…
        </span>
      )}

      {note && (
        <span
          className={`absolute left-1/2 top-full z-20 mt-1.5 w-max max-w-[200px] -translate-x-1/2 rounded-lg px-2.5 py-1 text-center text-[11px] font-medium text-white shadow-pop ${
            state?.ok ? "bg-emerald-600" : "bg-red-600"
          }`}
        >
          {note}
        </span>
      )}
    </div>
  );
}
