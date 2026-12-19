// Cart SQL that takes the db as a parameter (no "server-only"), so integration tests
// can exercise the exact statements the app uses. App code goes through src/server/cart.ts.
import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { MAX_LINE_QTY } from "@/lib/cart-limits";

export { MAX_LINE_QTY };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string | undefined | null): s is string => !!s && UUID_RE.test(s);

type Rows<T> = { rows: T[] };
const rows = <T>(r: unknown) => (r as Rows<T>).rows;

/** The user's cart id, created on first use. */
export async function ensureUserCart(db: Db, userId: string): Promise<string> {
  // Two statements on purpose: when a concurrent request inserts first, ON CONFLICT DO
  // NOTHING returns nothing and a SELECT in the *same* statement would still use the old
  // snapshot. A separate SELECT (READ COMMITTED) sees the other request's row.
  const ins = await db.execute(sql`
    INSERT INTO carts (user_id) VALUES (${userId}::uuid)
    ON CONFLICT (user_id) DO NOTHING
    RETURNING id`);
  const created = rows<{ id: string }>(ins)[0];
  if (created) return created.id;
  const r = await db.execute(sql`SELECT id FROM carts WHERE user_id = ${userId}::uuid`);
  const found = rows<{ id: string }>(r)[0];
  if (!found) throw new Error("user cart missing after upsert");
  return found.id;
}

/** A guest cart id from the cookie, only if it still exists and has no owner. */
export async function findGuestCart(db: Db, cartId: string | undefined | null): Promise<string | null> {
  if (!isUuid(cartId)) return null;
  const r = await db.execute(sql`SELECT id FROM carts WHERE id = ${cartId} AND user_id IS NULL`);
  return rows<{ id: string }>(r)[0]?.id ?? null;
}

export async function createGuestCart(db: Db): Promise<string> {
  const r = await db.execute(sql`INSERT INTO carts DEFAULT VALUES RETURNING id`);
  return rows<{ id: string }>(r)[0].id;
}

/**
 * Moves every line of an ownerless guest cart into the user's cart in one statement.
 * Duplicate variants add up, capped at 99. The guest cart row is removed afterwards.
 * Safe to run twice or concurrently: the DELETE ... RETURNING hands each row out once.
 */
export async function mergeGuestCart(db: Db, guestCartId: string, userId: string): Promise<number> {
  if (!isUuid(guestCartId)) return 0;
  const userCartId = await ensureUserCart(db, userId);
  if (userCartId === guestCartId) return 0;
  const r = await db.execute(sql`
    WITH moved AS (
      DELETE FROM cart_items ci
      USING carts c
      WHERE ci.cart_id = c.id AND c.id = ${guestCartId} AND c.user_id IS NULL
      RETURNING ci.variant_id, ci.qty
    )
    INSERT INTO cart_items (cart_id, variant_id, qty)
    SELECT ${userCartId}::uuid, variant_id, LEAST(qty, ${MAX_LINE_QTY}::int) FROM moved
    ON CONFLICT (cart_id, variant_id)
      DO UPDATE SET qty = LEAST(cart_items.qty + EXCLUDED.qty, ${MAX_LINE_QTY}::int)
    RETURNING variant_id`);
  await db.execute(sql`DELETE FROM carts WHERE id = ${guestCartId} AND user_id IS NULL`);
  await db.execute(sql`UPDATE carts SET updated_at = now() WHERE id = ${userCartId}`);
  return rows(r).length;
}

export type AddResult = { ok: true; qty: number; clamped: boolean } | { ok: false; reason: "unavailable" | "out_of_stock" };

/** Adds qty of a variant; the line is capped at min(99, current stock). */
export async function addLine(db: Db, cartId: string, variantId: number, qty: number): Promise<AddResult> {
  const r = await db.execute(sql`
    SELECT v.stock FROM product_variants v JOIN products p ON p.id = v.product_id
    WHERE v.id = ${variantId} AND p.status = 'active'`);
  const v = rows<{ stock: number }>(r)[0];
  if (!v) return { ok: false, reason: "unavailable" };
  const cap = Math.min(MAX_LINE_QTY, v.stock);
  if (cap <= 0) return { ok: false, reason: "out_of_stock" };
  // `prev` reads the snapshot from before the upsert, so we can tell whether the cap bit.
  const up = await db.execute(sql`
    WITH prev AS (SELECT qty FROM cart_items WHERE cart_id = ${cartId} AND variant_id = ${variantId})
    INSERT INTO cart_items (cart_id, variant_id, qty)
    VALUES (${cartId}::uuid, ${variantId}::int, LEAST(${qty}::int, ${cap}::int))
    ON CONFLICT (cart_id, variant_id)
      DO UPDATE SET qty = LEAST(cart_items.qty + EXCLUDED.qty, ${cap}::int)
    RETURNING qty, COALESCE((SELECT qty FROM prev), 0) AS prev`);
  await db.execute(sql`UPDATE carts SET updated_at = now() WHERE id = ${cartId}`);
  const line = rows<{ qty: number; prev: number }>(up)[0];
  return { ok: true, qty: line.qty, clamped: line.qty < line.prev + qty };
}

/** Sets a line's qty (0 removes it); capped at min(99, stock). Returns the stored qty. */
export async function setLineQty(db: Db, cartId: string, variantId: number, qty: number): Promise<number> {
  if (qty <= 0) {
    await db.execute(sql`DELETE FROM cart_items WHERE cart_id = ${cartId} AND variant_id = ${variantId}`);
    return 0;
  }
  const r = await db.execute(sql`
    UPDATE cart_items ci SET qty = GREATEST(1, LEAST(${qty}::int, ${MAX_LINE_QTY}::int, v.stock))
    FROM product_variants v
    WHERE ci.cart_id = ${cartId} AND ci.variant_id = ${variantId} AND v.id = ci.variant_id
    RETURNING ci.qty`);
  await db.execute(sql`UPDATE carts SET updated_at = now() WHERE id = ${cartId}`);
  return rows<{ qty: number }>(r)[0]?.qty ?? 0;
}

export type RawLine = {
  variantId: number;
  productId: number;
  qty: number;
  priceMnt: number;
  compareAtMnt: number | null;
  stock: number;
  color: string | null;
  size: string | null;
  sku: string;
};

/** Live price and stock for each line of an active product, oldest first. */
export async function readLines(db: Db, cartId: string): Promise<RawLine[]> {
  const r = await db.execute(sql`
    SELECT ci.variant_id AS "variantId", v.product_id AS "productId", ci.qty,
           v.price_mnt AS "priceMnt", v.compare_at_mnt AS "compareAtMnt", v.stock,
           v.color, v.size, v.sku
    FROM cart_items ci
    JOIN product_variants v ON v.id = ci.variant_id
    JOIN products p ON p.id = v.product_id AND p.status = 'active'
    WHERE ci.cart_id = ${cartId}
    ORDER BY ci.added_at, ci.variant_id`);
  return rows<RawLine>(r);
}
