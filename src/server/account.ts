import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { authUsers } from "@/db/auth-schema";

/** Name/email read from neon_auth.user (fresh: the session cookie may cache the old name). */
export async function getProfile(userId: string) {
  const [u] = await db().select({ name: authUsers.name, email: authUsers.email }).from(authUsers).where(eq(authUsers.id, userId)).limit(1);
  return u ? { name: u.name ?? "", email: u.email ?? "" } : null;
}

export type OrderPreview = {
  id: number;
  status: string;
  totalMnt: number;
  createdAt: Date;
  itemCount: number;
  firstItem: { name: string; imageUrl: string | null } | null;
};

/** The user's orders, newest first, with a one-line summary for lists. */
export async function orderPreviews(userId: string, limit = 50): Promise<OrderPreview[]> {
  const o = schema.orders;
  const list = await db()
    .select({ id: o.id, status: o.status, totalMnt: o.totalMnt, createdAt: o.createdAt })
    .from(o)
    .where(eq(o.userId, userId))
    .orderBy(desc(o.createdAt))
    .limit(limit);
  if (list.length === 0) return [];
  const it = schema.orderItems;
  const items = await db()
    .select({ orderId: it.orderId, name: it.name, imageUrl: it.imageUrl, qty: it.qty })
    .from(it)
    .where(inArray(
      it.orderId,
      list.map((x) => x.id),
    ))
    .orderBy(it.id);
  return list.map((x) => {
    const mine = items.filter((i) => i.orderId === x.id);
    return {
      ...x,
      itemCount: mine.reduce((a, i) => a + i.qty, 0),
      firstItem: mine[0] ? { name: mine[0].name, imageUrl: mine[0].imageUrl } : null,
    };
  });
}

export type TimelineStep = { status: "paid" | "processing" | "shipped" | "delivered"; label: string; at: Date | null; done: boolean; note?: string };

const STEPS = [
  { status: "paid", label: "Төлөгдсөн" },
  { status: "processing", label: "Бэлтгэж буй" },
  { status: "shipped", label: "Хүргэлтэд гарсан" },
  { status: "delivered", label: "Хүргэгдсэн" },
] as const;

/**
 * Fulfilment timeline from order_events (status_changed rows). A step counts as done when it
 * was ever reached, so a refund after delivery still shows the full path.
 */
export async function orderTimeline(order: { id: number; status: string; paidAt: Date | null; carrier: string | null; trackingNumber: string | null }): Promise<TimelineStep[]> {
  const e = schema.orderEvents;
  const events = await db()
    .select({ status: e.status, at: e.createdAt })
    .from(e)
    .where(and(eq(e.orderId, order.id), eq(e.type, "status_changed"), sql`${e.status} IN ('paid', 'processing', 'shipped', 'delivered')`))
    .orderBy(e.createdAt);
  const first = new Map<string, Date>();
  for (const x of events) if (x.status && !first.has(x.status)) first.set(x.status, x.at);
  if (order.paidAt && !first.has("paid")) first.set("paid", order.paidAt);
  // A later step implies the earlier ones (e.g. seed orders without events).
  let reached = -1;
  STEPS.forEach((s, i) => {
    if (first.has(s.status) || order.status === s.status) reached = i;
  });
  return STEPS.map((s, i) => ({
    status: s.status,
    label: s.label,
    at: first.get(s.status) ?? null,
    done: i <= reached,
    note: s.status === "shipped" && order.carrier ? [order.carrier, order.trackingNumber].filter(Boolean).join(" · ") : undefined,
  }));
}
