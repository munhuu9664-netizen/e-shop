import { timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { reconcile } from "@/server/payments-core";
import { emailDeps } from "@/server/email";
import { flushOutbox } from "@/server/email-core";
import { paymentDeps } from "@/server/payments";

/** Vercel Cron (vercel.json, every 5 min) sends `Authorization: Bearer $CRON_SECRET`. */
function authorized(req: Request): boolean {
  const { CRON_SECRET } = getEnv("CRON_SECRET");
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${CRON_SECRET}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  if (!authorized(req)) return new Response("unauthorized", { status: 401 });
  const summary = await reconcile(paymentDeps());
  // Emails the request-time flush missed (Resend down, crash, cold start): retried with backoff.
  const emails = await flushOutbox(emailDeps(), { batch: 50 }).catch((e) => {
    console.error("[cron] email flush failed", e);
    return null;
  });
  return Response.json({ ...summary, emails }, { headers: { "cache-control": "no-store" } });
}
