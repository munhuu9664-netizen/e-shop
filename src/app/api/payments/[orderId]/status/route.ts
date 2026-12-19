import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/db";
import { getOrderForUser, parseOrderNumber } from "@/server/orders";
import { rateLimit, refreshPaymentStatus } from "@/server/payments-core";
import { paymentDeps } from "@/server/payments";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/**
 * Pay-page polling (every 3 s while visible). Owner only; 404 for anyone else.
 * Verify.MN is asked at most once per 3 s per payment (lastCheckedAt), `?check=1` forces it.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/payments/[orderId]/status">) {
  const user = await getSessionUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const orderId = parseOrderNumber((await ctx.params).orderId);
  const order = orderId ? await getOrderForUser(orderId, user.id) : null;
  if (!order) return json({ error: "not_found" }, 404);

  if (!(await rateLimit(db(), `status:${order.id}`, 30, 60))) return json({ error: "rate_limited" }, 429);
  const force = new URL(req.url).searchParams.get("check") === "1";
  if (force && !(await rateLimit(db(), `status-force:${user.id}`, 10, 60))) return json({ error: "rate_limited" }, 429);

  const view = await refreshPaymentStatus(paymentDeps(), order.id, { force });
  return json(view);
}
