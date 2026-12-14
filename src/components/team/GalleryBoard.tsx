import { uploadPhotosAction } from "@/lib/galleryActions";
import { formatDateTime, formatSize } from "@/lib/format";
import UploadSubmitButton from "@/components/UploadSubmitButton";
import Icon from "@/components/Icon";
import DeletePhotoButton from "./DeletePhotoButton";
import PhotoDropzone from "./PhotoDropzone";
import type { TeamPhoto } from "@/lib/gallery";

/** 团队相册（V18）：团队成员共用照片墙，用来放开工照、白板、线下讨论、答辩现场。
 *  上传=团队成员（一次最多 9 张，单张 ≤10MB，只收图片）；删除=上传者本人或管理员。
 *  图片走 /api/gallery/[photoId]，未登录或非本团队成员都拿不到。
 *  V18 美化：上传区改两栏（左拖拽区 / 右配文与按钮），避免宽屏被拉成一条长条；
 *  统计改胶囊；照片卡 hover 出「看原图」遮罩。 */
export default function GalleryBoard({
  teamId,
  userId,
  isAdmin,
  photos,
  teamName,
}: {
  teamId: string;
  userId: string;
  isAdmin: boolean;
  photos: TeamPhoto[];
  teamName: string;
}) {
  const totalSize = photos.reduce((s, p) => s + p.size, 0);
  const canDelete = (p: TeamPhoto) => isAdmin || p.uploaderId === userId;

  return (
    <div className="space-y-5">
      {/* 上传卡：宽屏两栏，窄屏上下堆叠 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300">
              <Icon name="upload" className="h-4 w-4" />
            </span>
            上传照片
          </h2>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            一次最多 9 张 · 单张 ≤10MB · 支持 JPG / PNG / WebP / GIF
          </p>
        </div>

        <form
          action={uploadPhotosAction}
          className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-stretch"
        >
          <input type="hidden" name="teamId" value={teamId} />

          <PhotoDropzone />

          <div className="flex flex-col gap-2 rounded-xl bg-slate-50/70 p-3.5 ring-1 ring-slate-100 dark:bg-slate-800/30 dark:ring-slate-800">
            <label
              htmlFor="gallery-caption"
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              配一句话（可选）
            </label>
            <input
              id="gallery-caption"
              name="caption"
              placeholder="比如：第一次线下开会、白板讨论"
              maxLength={100}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <p className="text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
              照片只有本团队成员能看到；同一批上传共用这句说明。
            </p>
            <div className="mt-auto pt-1">
              <UploadSubmitButton label="上传到相册" />
            </div>
          </div>
        </form>
      </section>

      {/* 照片墙 */}
      <section>
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300">
              <Icon name="image" className="h-4 w-4" />
            </span>
            {teamName} · 相册
          </h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            {photos.length} 张 · {formatSize(totalSize)}
          </span>
        </div>

        {photos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-amber-300/70 bg-gradient-to-br from-amber-50 to-white px-5 py-10 text-center dark:border-amber-500/30 dark:from-amber-900/10 dark:to-slate-900">
            <img
              src="/naibao.png"
              alt="奶包"
              width={48}
              height={48}
              className="mx-auto h-12 w-12 rounded-full object-cover ring-2 ring-white/70 dark:ring-slate-800"
            />
            <p className="mt-3 text-sm font-medium text-amber-800 dark:text-amber-200">
              相册还是空的
            </p>
            <p className="mt-1 text-xs text-amber-700/80 dark:text-amber-300/70">
              把开工照、白板照、线下讨论、答辩现场扔进来，比文字更容易记住这是你们干的活。
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4">
            {photos.map((p, idx) => (
              <figure
                key={p.id}
                className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-card-hover dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <a
                  href={`/api/gallery/${p.id}`}
                  target="_blank"
                  rel="noreferrer"
                  title="点开看原图"
                  className="relative block aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/gallery/${p.id}`}
                    alt={p.caption ?? `${p.uploaderName} 上传的照片`}
                    loading={idx < 6 ? "eager" : "lazy"}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                  />
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/0 opacity-0 transition duration-200 group-hover:bg-slate-900/35 group-hover:opacity-100">
                    <span className="flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-pop">
                      <Icon name="eye" className="h-3.5 w-3.5" />
                      看原图
                    </span>
                  </span>
                </a>
                <figcaption className="px-3 py-2">
                  {p.caption && (
                    <p className="mb-1 line-clamp-2 text-xs font-medium leading-relaxed text-slate-700 dark:text-slate-200">
                      {p.caption}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate text-[11px] text-slate-400 dark:text-slate-500">
                      {p.uploaderName}
                    </span>
                    {canDelete(p) && (
                      <DeletePhotoButton
                        photoId={p.id}
                        label={p.caption ?? p.uploaderName}
                      />
                    )}
                  </div>
                  <p className="mt-0.5 text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                    {formatDateTime(p.createdAt)}
                  </p>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
