import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Ownership-checked order read. Returns null both when the order does not exist and
 * when it belongs to someone else, so callers render the same 404 for both.
 */
export async function getOrderForUser(orderId: number, userId: string) {
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return null;
  const [order] = await db()
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, userId)))
    .limit(1);
  if (!order) return null;
  const items = await db().select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id));
  return { ...order, items };
}

export async function listOrdersForUser(userId: string, limit = 20) {
  return db()
    .select({
      id: schema.orders.id,
      status: schema.orders.status,
      totalMnt: schema.orders.totalMnt,
      createdAt: schema.orders.createdAt,
    })
    .from(schema.orders)
    .where(eq(schema.orders.userId, userId))
    .orderBy(desc(schema.orders.createdAt))
    .limit(limit);
}

/** The user's most recent shipping address, to pre-fill checkout. */
export async function lastAddressFor(userId: string) {
  const [o] = await db()
    .select({ address: schema.orders.shippingAddress })
    .from(schema.orders)
    .where(eq(schema.orders.userId, userId))
    .orderBy(desc(schema.orders.createdAt))
    .limit(1);
  return o?.address ?? null;
}

/** Slugs of the products that are still on sale (links and review buttons on order pages). */
export async function productSlugs(productIds: number[]): Promise<Map<number, string>> {
  if (productIds.length === 0) return new Map();
  const p = schema.products;
  const r = await db()
    .select({ id: p.id, slug: p.slug })
    .from(p)
    .where(and(inArray(p.id, productIds), eq(p.status, "active")));
  return new Map(r.map((x) => [x.id, x.slug]));
}

/** Latest payment of an order (owner already checked by the caller). */
export async function latestPayment(orderId: number) {
  const [p] = await db()
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.orderId, orderId))
    .orderBy(desc(schema.payments.id))
    .limit(1);
  return p ?? null;
}

/** Display number: ORD-1042 */
export const orderNumber = (id: number) => `ORD-${id}`;

/** Parses "ORD-1042" or "1042" → 1042, else null. */
export function parseOrderNumber(raw: string): number | null {
  const m = /^(?:ORD-)?(\d{1,9})$/i.exec(raw.trim());
  return m ? Number(m[1]) : null;
}
