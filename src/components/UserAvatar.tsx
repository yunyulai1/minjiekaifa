"use client";

// 用户头像（V16）：已设置头像显示图片，没设置则显示「首字色块」。上传成功后
// ProfileDialog dispatch `avatar:updated`，这里监听并强制重新拉图。
//
// V17 修正「初始头像显示成裂开的图片」：
// 之前没头像时接口返回 404，浏览器会把「破图标」画在头像位置上，React 的
// onError 绑定晚于浏览器报错还可能漏掉事件，于是破图标和首字叠在一起。
// 现在接口对没头像的用户返回 1×1 透明 PNG，这里改成「首字色块永远垫底，
// 上面盖一层 <img>」，有图就正常显示、没图就是透明——视觉上只剩首字色块，
// 而且完全不依赖 JS 是否已经 hydrate。
import { useEffect, useRef, useState } from "react";
import { avatarClass } from "@/lib/colors";

interface Props {
  userId: string;
  name: string;
  size?: number;
  /** 形状：默认圆形，项目卡里也可传 rounded-xl */
  rounded?: string;
  className?: string;
}

export default function UserAvatar({
  userId,
  name,
  size = 36,
  rounded = "rounded-full",
  className = "",
}: Props) {
  const [failed, setFailed] = useState(false);
  const [bust, setBust] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    function onUpdated(e: Event) {
      const detail = (e as CustomEvent<{ userId?: string }>).detail;
      if (detail?.userId && detail.userId !== userId) return;
      setFailed(false);
      setBust(Date.now());
    }
    window.addEventListener("avatar:updated", onUpdated);
    return () => window.removeEventListener("avatar:updated", onUpdated);
  }, [userId]);

  const initial = name.slice(0, 1);
  const fontSize = Math.max(10, Math.round(size * 0.36));

  // 图片真的坏了（非 404，比如文件损坏）才彻底放弃 img，只留首字色块
  if (failed) {
    return (
      <span
        title={name}
        className={`flex shrink-0 items-center justify-center font-bold text-white shadow-card ${rounded} ${avatarClass(name)} ${className}`}
        style={{ width: size, height: size, fontSize }}
      >
        {initial}
      </span>
    );
  }

  return (
    <span
      title={name}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden font-bold text-white shadow-card ${rounded} ${avatarClass(name)} ${className}`}
      style={{ width: size, height: size, fontSize }}
    >
      {initial}
      <img
        ref={imgRef}
        src={`/api/avatar/${userId}${bust ? `?v=${bust}` : ""}`}
        alt=""
        aria-label={name}
        width={size}
        height={size}
        onError={() => setFailed(true)}
        className={`absolute inset-0 h-full w-full object-cover ${rounded}`}
      />
    </span>
  );
}
