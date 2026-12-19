// Visitor identity for the AI allowance (prompt §12): the browser sends only a Fingerprint
// event id; the server fetches the event itself and takes the visitor id from it, so a
// client cannot pick its own id. Pure checks live here so unit tests cover them.
import type { Event } from "@fingerprint/node-sdk";

/** An identification older than this is not accepted (one event per message, sent right away). */
export const EVENT_MAX_AGE_MS = 2 * 60_000;

export type VisitorCheck = { ok: true; visitorId: string } | { ok: false; reason: "bot" | "replayed" | "stale" | "blocked" | "no_visitor" | "not_device" };

export function checkEvent(event: Event, now = Date.now(), opts: { requireRuleAllow?: boolean } = {}): VisitorCheck {
  if (event.source !== "device") return { ok: false, reason: "not_device" };
  // Good bots (crawlers, AI agents) are refused too: the allowance is for people.
  if (event.bot && event.bot !== "not_detected") return { ok: false, reason: "bot" };
  if (event.replayed) return { ok: false, reason: "replayed" };
  if (!Number.isFinite(event.timestamp) || now - event.timestamp > EVENT_MAX_AGE_MS || event.timestamp - now > 60_000) return { ok: false, reason: "stale" };
  if (event.rule_action?.type === "block") return { ok: false, reason: "blocked" };
  if (opts.requireRuleAllow && !event.rule_action) return { ok: false, reason: "blocked" };
  const visitorId = event.identification?.visitor_id;
  if (!visitorId) return { ok: false, reason: "no_visitor" };
  return { ok: true, visitorId: `fp:${visitorId}` };
}

/** Maps NEXT_PUBLIC_FINGERPRINT_REGION (client agent naming) to the server SDK's region names. */
export function serverRegion(region: string | undefined): "Global" | "EU" | "AP" {
  if (region === "eu") return "EU";
  if (region === "ap") return "AP";
  return "Global";
}
