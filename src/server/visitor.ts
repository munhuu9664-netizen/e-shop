import "server-only";
import { randomUUID } from "node:crypto";
import { FingerprintServerApiClient, ServerApiError } from "@fingerprint/node-sdk";
import { cookies } from "next/headers";
import { checkEvent, serverRegion } from "./visitor-core";

export type VisitorResult = { ok: true; visitorId: string; dev: boolean } | { ok: false; status: 400 | 403 | 503; error: string };

const DEV_COOKIE = "maison_dev_visitor";

export function fingerprintConfigured(): boolean {
  return !!(process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY && process.env.FINGERPRINT_SECRET_API_KEY);
}

let client: FingerprintServerApiClient | null = null;
function fp(): FingerprintServerApiClient {
  client ??= new FingerprintServerApiClient({
    apiKey: process.env.FINGERPRINT_SECRET_API_KEY!,
    region: serverRegion(process.env.NEXT_PUBLIC_FINGERPRINT_REGION),
  });
  return client;
}

/**
 * Who is asking, for the daily allowance. With Fingerprint configured the id comes only
 * from the server-side event lookup. Without it (local development, before the keys are
 * set) a random httpOnly cookie stands in; production never takes that path.
 */
export async function resolveVisitor(eventId: string | null): Promise<VisitorResult> {
  if (!fingerprintConfigured()) {
    if (process.env.VERCEL_ENV === "production") return { ok: false, status: 503, error: "unavailable" };
    const jar = await cookies();
    let id = jar.get(DEV_COOKIE)?.value;
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
      id = randomUUID();
      jar.set(DEV_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
    }
    return { ok: true, visitorId: `dev:${id}`, dev: true };
  }

  if (!eventId) return { ok: false, status: 400, error: "identification_required" };
  const rulesetId = process.env.FINGERPRINT_RULESET_ID || undefined;
  try {
    const event = await fp().getEvent(eventId, rulesetId ? { ruleset_id: rulesetId } : undefined);
    const check = checkEvent(event, Date.now(), { requireRuleAllow: !!rulesetId });
    if (!check.ok) return { ok: false, status: 403, error: check.reason };
    return { ok: true, visitorId: check.visitorId, dev: false };
  } catch (err) {
    if (err instanceof ServerApiError && (err.statusCode === 404 || err.statusCode === 400)) return { ok: false, status: 403, error: "unknown_event" };
    console.error("fingerprint lookup failed", err instanceof Error ? err.message : err);
    return { ok: false, status: 503, error: "identification_unavailable" };
  }
}
