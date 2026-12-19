"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { getSessionUser } from "@/lib/auth/session";
import type { ActionResult } from "@/lib/shop-types";
import { cartForUpdate, cartForWrite, loadShopState } from "./cart";
import { addLine, MAX_LINE_QTY, setLineQty } from "./cart-core";

const id = z.number().int().positive().max(2_147_483_647);
const qty = z.number().int().min(0).max(MAX_LINE_QTY);
const FAILED = "Алдаа гарлаа. Дахин оролдоно уу.";

async function guarded(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn();
  } catch (e) {
    console.error("[shop-action]", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: FAILED };
  }
}

export async function addToCart(variantId: number, quantity: number): Promise<ActionResult> {
  const input = z.object({ variantId: id, quantity: qty.min(1) }).safeParse({ variantId, quantity });
  if (!input.success) return { ok: false, error: FAILED };
  return guarded(async () => {
    const user = await getSessionUser();
    const cartId = await cartForWrite(user);
    const r = await addLine(db(), cartId, input.data.variantId, input.data.quantity);
    if (!r.ok) return { ok: false, error: r.reason === "out_of_stock" ? "Энэ бараа дууссан байна." : "Энэ бараа одоо худалдаалагдахгүй байна." };
    const state = await loadShopState(user);
    return { ok: true, state, message: r.clamped ? `Нөөцөд байгаа ${r.qty} ширхэг хүртэл нэмэгдлээ.` : undefined };
  });
}

export async function setCartQty(variantId: number, quantity: number): Promise<ActionResult> {
  const input = z.object({ variantId: id, quantity: qty }).safeParse({ variantId, quantity });
  if (!input.success) return { ok: false, error: FAILED };
  return guarded(async () => {
    const user = await getSessionUser();
    const cartId = await cartForUpdate(user);
    let message: string | undefined;
    if (cartId) {
      const stored = await setLineQty(db(), cartId, input.data.variantId, input.data.quantity);
      if (input.data.quantity > 0 && stored < input.data.quantity) message = `Нөөцөд ${stored} ширхэг л байна.`;
    }
    return { ok: true, state: await loadShopState(user), message };
  });
}

export async function removeFromCart(variantId: number): Promise<ActionResult> {
  return setCartQty(variantId, 0);
}

export async function toggleWishlist(productId: number, on: boolean): Promise<ActionResult> {
  const input = z.object({ productId: id, on: z.boolean() }).safeParse({ productId, on });
  if (!input.success) return { ok: false, error: FAILED };
  return guarded(async () => {
    const user = await getSessionUser();
    if (!user) return { ok: false, needsAuth: true, error: "Хадгалахын тулд нэвтэрнэ үү." };
    const w = schema.wishlistItems;
    if (input.data.on) {
      const [p] = await db()
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(and(eq(schema.products.id, input.data.productId), eq(schema.products.status, "active")));
      if (!p) return { ok: false, error: "Энэ бараа олдсонгүй." };
      await db().insert(w).values({ userId: user.id, productId: p.id }).onConflictDoNothing();
    } else {
      await db().delete(w).where(and(eq(w.userId, user.id), eq(w.productId, input.data.productId)));
    }
    return { ok: true, state: await loadShopState(user) };
  });
}
