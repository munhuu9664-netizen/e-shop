/** Upload limits (plan phase 6). Checked in the browser before upload and again on save. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

const endpoint = () => (process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT ?? "").replace(/\/+$/, "");

/** True for files served from this account's ImageKit endpoint (what the uploader produces). */
export function isImageKitUrl(url: string): boolean {
  const base = endpoint();
  return !!base && (url === base || url.startsWith(`${base}/`));
}

/**
 * ImageKit adaptive bitrate streaming (docs: imagekit.io/docs/adaptive-bitrate-streaming):
 * `<video url>/ik-master.m3u8?tr=sr-…`. The first request returns 202 while variants are
 * generated; the player then falls back to the MP4 until the manifest is ready.
 */
export function hlsUrlFor(videoUrl: string): string | null {
  if (!isImageKitUrl(videoUrl)) return null;
  const clean = videoUrl.split("?")[0];
  return `${clean}/ik-master.m3u8?tr=sr-360_480_720_1080`;
}
