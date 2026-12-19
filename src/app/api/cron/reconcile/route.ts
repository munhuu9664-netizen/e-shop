import { timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { reconcile } from "@/server/payments-core";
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
  return Response.json(summary, { headers: { "cache-control": "no-store" } });
}
