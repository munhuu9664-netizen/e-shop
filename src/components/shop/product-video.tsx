"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Plays an HLS stream when available (native on Safari, hls.js elsewhere) and falls back to MP4.
 * ImageKit uploads get an HLS manifest URL (lib/imagekit.ts hlsUrlFor); local placeholders play MP4.
 */
export function ProductVideo({ hlsSrc, mp4Src, poster, label }: { hlsSrc?: string | null; mp4Src: string; poster?: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [useMp4, setUseMp4] = useState(!hlsSrc);

  useEffect(() => {
    const video = ref.current;
    if (!video || !hlsSrc || useMp4) return;
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = hlsSrc;
      return;
    }
    let destroyed = false;
    let hls: import("hls.js").default | undefined;
    import("hls.js").then(({ default: Hls }) => {
      if (destroyed) return;
      if (!Hls.isSupported()) return setUseMp4(true);
      hls = new Hls();
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) setUseMp4(true);
      });
      hls.loadSource(hlsSrc);
      hls.attachMedia(video);
    });
    return () => {
      destroyed = true;
      hls?.destroy();
    };
  }, [hlsSrc, useMp4]);

  return (
    <video
      ref={ref}
      src={useMp4 ? mp4Src : undefined}
      poster={poster}
      aria-label={label}
      controls
      muted
      playsInline
      loop
      preload="metadata"
      onError={() => setUseMp4(true)}
      className="h-full w-full object-cover"
    />
  );
}
