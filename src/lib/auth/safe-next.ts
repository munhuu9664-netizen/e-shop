/**
 * Returns a same-site path for ?next= redirects, or the fallback.
 * Rejects absolute URLs, protocol-relative (//evil), backslash tricks (/\evil),
 * control characters, and anything that resolves to another origin.
 */
export function safeNext(raw: string | null | undefined, fallback = "/"): string {
  if (typeof raw !== "string") return fallback;
  const value = raw.trim();
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const base = "http://same.invalid";
    const url = new URL(value, base);
    if (url.origin !== base) return fallback;
    const path = url.pathname + url.search + url.hash;
    // Never bounce back into the auth pages themselves.
    if (url.pathname.startsWith("/auth/")) return fallback;
    return path;
  } catch {
    return fallback;
  }
}
