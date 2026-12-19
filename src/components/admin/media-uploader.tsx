"use client";

import { ImageKitAbortError, ImageKitInvalidRequestError, ImageKitServerError, ImageKitUploadNetworkError, upload } from "@imagekit/next";
import { ArrowDownIcon, ArrowUpIcon, FilmIcon, ImagePlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, VIDEO_TYPES } from "@/lib/imagekit";

export type MediaItem = { type: "image" | "video"; url: string; alt: string };

const MB = 1024 * 1024;

/** Signed direct upload to ImageKit (credentials from /api/imagekit/auth, admins only). */
export function MediaUploader({ items, onChange, error }: { items: MediaItem[]; onChange: (next: MediaItem[]) => void; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);

  const pick = async (file: File) => {
    const isImage = IMAGE_TYPES.includes(file.type);
    const isVideo = VIDEO_TYPES.includes(file.type);
    if (!isImage && !isVideo) return toast.error("Зөвхөн JPG, PNG, WebP, AVIF зураг эсвэл MP4, WebM, MOV видео.");
    if (isImage && file.size > MAX_IMAGE_BYTES) return toast.error(`Зураг ${MAX_IMAGE_BYTES / MB}MB-аас ихгүй байна.`);
    if (isVideo && file.size > MAX_VIDEO_BYTES) return toast.error(`Видео ${MAX_VIDEO_BYTES / MB}MB-аас ихгүй байна.`);

    let auth: { token: string; expire: number; signature: string; publicKey: string };
    try {
      const res = await fetch("/api/imagekit/auth", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      auth = await res.json();
    } catch {
      return toast.error("Байршуулах эрх авч чадсангүй (ImageKit тохиргоог шалгана уу).");
    }
    abort.current = new AbortController();
    setProgress(0);
    try {
      const r = await upload({
        file,
        fileName: file.name,
        folder: "/maison/products",
        useUniqueFileName: true,
        ...auth,
        onProgress: (e) => setProgress(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
        abortSignal: abort.current.signal,
      });
      if (!r.url) throw new Error("no url");
      onChange([...items, { type: isVideo ? "video" : "image", url: r.url, alt: "" }]);
      toast.success("Байршуулагдлаа. «Хадгалах» дарж бүртгэнэ үү.");
    } catch (e) {
      if (e instanceof ImageKitAbortError) toast.message("Цуцаллаа.");
      else if (e instanceof ImageKitInvalidRequestError) toast.error(`ImageKit: ${e.message}`);
      else if (e instanceof ImageKitUploadNetworkError) toast.error("Сүлжээний алдаа. Дахин оролдоно уу.");
      else if (e instanceof ImageKitServerError) toast.error("ImageKit серверийн алдаа.");
      else toast.error("Байршуулж чадсангүй.");
    } finally {
      setProgress(null);
      abort.current = null;
    }
  };

  const move = (i: number, d: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="media-list">
        {items.map((m, i) => (
          <li key={`${m.url}-${i}`} className="space-y-2 rounded-xl border bg-background p-2">
            <div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
              {m.type === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- admin preview of arbitrary uploads
                <img src={m.url} alt={m.alt} className="size-full object-cover" />
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
                  <FilmIcon className="size-6" /> Видео
                </div>
              )}
              {i === 0 && <span className="absolute top-1 left-1 rounded-full bg-background/90 px-2 py-0.5 text-[10px]">Нүүр</span>}
            </div>
            <Input value={m.alt} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))} placeholder="Alt текст" aria-label={`${i + 1}-р файлын alt текст`} className="h-8 text-xs" maxLength={200} />
            <div className="flex justify-between">
              <div className="flex">
                <Button type="button" variant="ghost" size="icon-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Өмнө нь">
                  <ArrowUpIcon />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Дараа нь">
                  <ArrowDownIcon />
                </Button>
              </div>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Устгах">
                <Trash2Icon />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <input
        ref={input}
        type="file"
        accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(",")}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void pick(f);
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" className="rounded-full" disabled={progress !== null || items.length >= 12} onClick={() => input.current?.click()}>
          <ImagePlusIcon /> Зураг / видео нэмэх
        </Button>
        {progress !== null && (
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            {progress}%
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => abort.current?.abort()} aria-label="Байршуулалтыг цуцлах">
              <XIcon />
            </Button>
          </span>
        )}
        <span className="text-xs text-muted-foreground">Зураг ≤10MB, видео ≤100MB · 12 хүртэл файл</span>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
