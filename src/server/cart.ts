import "server-only";
import { desc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import { db, schema } from "@/db";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import type { CartLine, ShopState } from "@/lib/shop-types";
import { getActiveCatalog } from "./catalog";
import { createGuestCart, ensureUserCart, findGuestCart, isUuid, mergeGuestCart, readLines } from "./cart-core";

export const CART_COOKIE = "cart_id";
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

async function findUserCart(userId: string): Promise<string | null> {
  const [row] = await db().select({ id: schema.carts.id }).from(schema.carts).where(eq(schema.carts.userId, userId)).limit(1);
  return row?.id ?? null;
}

async function buildLines(cartId: string | null): Promise<CartLine[]> {
  if (!cartId) return [];
  const [raw, catalog] = await Promise.all([readLines(db(), cartId), getActiveCatalog()]);
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const lines: CartLine[] = [];
  for (const l of raw) {
    const p = byId.get(l.productId);
    if (!p) continue; // just deactivated; cache will catch up
    const image = p.colors.find((c) => c.name === l.color)?.image ?? p.images[0]?.url ?? null;
    lines.push({
      ...l,
      slug: p.slug,
      name: p.name,
      categorySlug: p.categorySlug,
      image,
      deliveryZone: p.deliveryZone,
    });
  }
  return lines;
}

async function wishlistIds(userId: string): Promise<number[]> {
  const rows = await db()
    .select({ id: schema.wishlistItems.productId })
    .from(schema.wishlistItems)
    .where(eq(schema.wishlistItems.userId, userId))
    .orderBy(desc(schema.wishlistItems.createdAt));
  return rows.map((r) => r.id);
}

/**
 * Uncached read for server actions (after a write). A signed-in visitor who still carries
 * a guest cookie gets that cart merged in here; the stale cookie is cleared by the next
 * server action, since cookies cannot be written during render.
 */
export async function loadShopState(user?: SessionUser | null): Promise<ShopState> {
  const u = user === undefined ? await getSessionUser() : user;
  const guest = (await cookies()).get(CART_COOKIE)?.value;
  let cartId: string | null;
  if (u) {
    if (isUuid(guest)) await mergeGuestCart(db(), guest, u.id);
    cartId = await findUserCart(u.id);
  } else {
    cartId = await findGuestCart(db(), guest);
  }
  const [lines, wishlist] = await Promise.all([buildLines(cartId), u ? wishlistIds(u.id) : Promise.resolve([])]);
  return { signedIn: !!u, lines, wishlist };
}

/** Per-request state for rendering (layout promise, /cart, /wishlist). */
export const getShopState = cache(async (): Promise<ShopState> => {
  // Outside the try: during prerendering this never resolves, and that is not a failure.
  await connection();
  try {
    return await loadShopState();
  } catch (e) {
    // Never take the whole shop down because the bag failed to load.
    console.error("[cart] load failed:", e instanceof Error ? e.message : "unknown error");
    return { signedIn: false, lines: [], wishlist: [], unavailable: true };
  }
});

/**
 * Cart to write to, for server actions only (may set or clear the cookie).
 * The cookie only ever points at an ownerless cart.
 */
export async function cartForWrite(user: SessionUser | null): Promise<string> {
  const jar = await cookies();
  const guest = jar.get(CART_COOKIE)?.value;
  if (user) {
    if (isUuid(guest)) await mergeGuestCart(db(), guest, user.id);
    if (guest !== undefined) jar.delete(CART_COOKIE);
    return ensureUserCart(db(), user.id);
  }
  const existing = await findGuestCart(db(), guest);
  if (existing) return existing;
  const id = await createGuestCart(db());
  jar.set(CART_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CART_COOKIE_MAX_AGE,
  });
  return id;
}

/** Cart to modify an existing line in, without creating one. */
export async function cartForUpdate(user: SessionUser | null): Promise<string | null> {
  if (user) return cartForWrite(user);
  return findGuestCart(db(), (await cookies()).get(CART_COOKIE)?.value);
}
