"use client";

// 个人资料弹窗（V16）：从侧边栏用户卡片点开，上传/更换/移除头像。
// 头像存 data/avatars，库里只记文件名；上传成功广播 avatar:updated 让全站头像刷新。
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import UserAvatar from "./UserAvatar";
import Icon from "./Icon";
import { removeAvatarAction, uploadAvatarAction } from "@/lib/profileActions";

interface Props {
  userId: string;
  name: string;
  email: string;
  /** 移动端顶栏用：只显示一个头像按钮，不显示名字与邮箱 */
  compact?: boolean;
}

const ACCEPT = "image/png,image/jpeg,image/webp,image/gif";

export default function ProfileDialog({ userId, name, email, compact = false }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function reset() {
    setFile(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setError(null);
    setNotice(null);
    // 清空原生 file input，才能再次选择同一个文件
    if (inputRef.current) inputRef.current.value = "";
  }

  function close() {
    if (busy) return;
    reset();
    setOpen(false);
  }

  function pick(f: File | null) {
    setError(null);
    setNotice(null);
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      setError("图片超过 2MB，压一下再传");
      return;
    }
    if (!ACCEPT.split(",").includes(f.type)) {
      setError("只支持 PNG / JPG / WebP / GIF");
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function save() {
    if (!file) {
      inputRef.current?.click();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("avatar", file);
      const res = await uploadAvatarAction(fd);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      window.dispatchEvent(
        new CustomEvent("avatar:updated", { detail: { userId } })
      );
      router.refresh();
      reset();
      setNotice("头像换好啦，全站已同步");
      setTimeout(() => setOpen(false), 1200);
    } catch {
      setError("上传出错了，稍后再试");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await removeAvatarAction();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      window.dispatchEvent(
        new CustomEvent("avatar:updated", { detail: { userId } })
      );
      router.refresh();
      reset();
      setNotice("已恢复成默认首字头像");
    } catch {
      setError("删除出错了，稍后再试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="点击设置头像"
        className={
          compact
            ? "flex items-center rounded-full transition hover:opacity-80"
            : "flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 text-left transition hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
        }
      >
        <UserAvatar userId={userId} name={name} size={compact ? 32 : 36} />
        {!compact && (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">
              {name}
            </span>
            <span className="block truncate text-xs text-slate-400 dark:text-slate-400">
              {email}
            </span>
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={close}
          />
          <div className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-soft dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
                  个人资料
                </h2>
                <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                  换个头像，组员在讨论区和看板上就能认出你
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                className="rounded-lg px-2 py-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                aria-label="关闭"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center gap-4">
              <UserAvatar
                userId={userId}
                name={name}
                size={72}
                className="ring-2 ring-white dark:ring-slate-700"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                  {name}
                </p>
                <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                  建议正方形图片，PNG / JPG / WebP，不超过 2MB
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 transition hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:text-slate-300 dark:hover:border-blue-500"
                  >
                    {preview ? "重新选择" : "选择图片"}
                  </button>
                  <button
                    type="button"
                    onClick={remove}
                    disabled={busy}
                    className="rounded-lg px-2.5 py-1 text-xs text-slate-400 transition hover:text-red-500 disabled:opacity-50"
                  >
                    恢复默认
                  </button>
                </div>
              </div>
            </div>

            {preview && (
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <img
                  src={preview}
                  alt="预览"
                  className="h-12 w-12 rounded-full object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                    {file?.name}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {((file?.size ?? 0) / 1024).toFixed(0)} KB · 待保存
                  </p>
                </div>
              </div>
            )}

            {error && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-900/20 dark:text-red-400">
                {error}
              </p>
            )}
            {notice && (
              <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400">
                {notice}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={close}
                disabled={busy}
                className="rounded-xl px-3 py-2 text-sm text-slate-500 transition hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="button"
                onClick={save}
                disabled={busy}
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-card transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "上传中…" : file ? "保存头像" : "选个图片"}
              </button>
            </div>

            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                // 先取文件再清空 value：否则选同一个文件不会再触发 change
                e.target.value = "";
                pick(f);
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}
