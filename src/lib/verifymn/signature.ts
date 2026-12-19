import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * QPay callback signature (verify.mn/docs/callback.md, re-checked 2026-12-18):
 *   header  x-verify-signature: t=<unix seconds>,s=<64 lowercase hex>
 *   signed  `<t>.<path>?<query>` — path and query exactly as received, not percent-decoded;
 *           no `?` when there is no query
 *   algo    HMAC-SHA256, key = the callback secret text itself
 *   window  reject (401) when t is more than 5 minutes from now
 * During rotation both the current and the previous secret are accepted.
 */
export const SIGNATURE_HEADER = "x-verify-signature";
export const SIGNATURE_TOLERANCE_SEC = 5 * 60;
const HEADER_RE = /^t=(\d+),s=([0-9a-f]{64})$/;

export function signCallback(secret: string, t: number, pathAndQuery: string): string {
  return createHmac("sha256", secret).update(`${t}.${pathAndQuery}`).digest("hex");
}

export function signatureHeader(secret: string, t: number, pathAndQuery: string): string {
  return `t=${t},s=${signCallback(secret, t, pathAndQuery)}`;
}

export type SignatureCheck = { ok: true } | { ok: false; reason: "missing" | "malformed" | "stale" | "mismatch" | "no_secret" };

export function verifyCallbackSignature(input: {
  header: string | null;
  pathAndQuery: string;
  secrets: (string | undefined)[];
  nowSec?: number;
}): SignatureCheck {
  const secrets = input.secrets.filter((s): s is string => !!s);
  if (secrets.length === 0) return { ok: false, reason: "no_secret" };
  if (!input.header) return { ok: false, reason: "missing" };
  const m = HEADER_RE.exec(input.header.trim());
  if (!m) return { ok: false, reason: "malformed" };
  const t = Number(m[1]);
  const now = input.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(t) || Math.abs(now - t) > SIGNATURE_TOLERANCE_SEC) return { ok: false, reason: "stale" };
  const given = Buffer.from(m[2], "hex");
  // Check every secret (no early exit) so timing does not reveal which one matched.
  let match = false;
  for (const secret of secrets) {
    const expected = Buffer.from(signCallback(secret, t, input.pathAndQuery), "hex");
    if (expected.length === given.length && timingSafeEqual(expected, given)) match = true;
  }
  return match ? { ok: true } : { ok: false, reason: "mismatch" };
}

/**
 * Raw `<path>?<query>` from a request URL string, without re-encoding.
 * `new URL()` may normalise percent-encoding, so slice the original string.
 */
export function rawPathAndQuery(requestUrl: string): string {
  const afterScheme = requestUrl.indexOf("//");
  const pathStart = afterScheme === -1 ? requestUrl.indexOf("/") : requestUrl.indexOf("/", afterScheme + 2);
  if (pathStart === -1) return "/";
  const raw = requestUrl.slice(pathStart);
  const hash = raw.indexOf("#");
  return hash === -1 ? raw : raw.slice(0, hash);
}
