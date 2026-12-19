/**
 * Phase 4 exit criterion (SQL level): merging a guest cart into a user's cart adds up
 * duplicate variants, caps each line at 99, and can run twice without double-counting.
 * Runs the exact statements from src/server/cart-core.ts against DATABASE_URL.
 * Needs E2E_BASE_URL only to create a throwaway user through Neon Auth.
 */
import { config } from "dotenv";
import { eq, inArray, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authUsers } from "@/db/auth-schema";
import { createDb, schema } from "@/db/client";
import { addLine, createGuestCart, ensureUserCart, findGuestCart, mergeGuestCart, setLineQty } from "@/server/cart-core";

config({ path: ".env.local", quiet: true });

const BASE = process.env.E2E_BASE_URL;
const EMAIL_PREFIX = "cart-int-";
const d = BASE ? describe : describe.skip;

d("cart merge (phase 4)", () => {
  const db = createDb(process.env.DATABASE_URL!);
  const guestCarts: string[] = [];
  let userId: string;
  let a: number; // in stock, plenty
  let b: number; // in stock
  let soldOut: number;

  const qtyOf = async (cartId: string) => {
    const rows = await db.select().from(schema.cartItems).where(eq(schema.cartItems.cartId, cartId));
    return Object.fromEntries(rows.map((r) => [r.variantId, r.qty]));
  };
  const newGuest = async () => {
    const id = await createGuestCart(db);
    guestCarts.push(id);
    return id;
  };

  beforeAll(async () => {
    const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE! },
      body: JSON.stringify({ name: "Cart int", email: `${EMAIL_PREFIX}${Date.now()}@example.com`, password: `Pw-${crypto.randomUUID()}` }),
    });
    expect(res.status).toBe(200);
    userId = ((await res.json()) as { user: { id: string } }).user.id;

    const v = await db.execute<{ id: number; stock: number }>(sql`
      SELECT v.id, v.stock FROM product_variants v JOIN products p ON p.id = v.product_id
      WHERE p.status = 'active' AND v.stock >= 5 ORDER BY v.id LIMIT 2`);
    [a, b] = v.rows.map((r) => r.id);
    const z = await db.execute<{ id: number }>(sql`SELECT id FROM product_variants WHERE stock = 0 ORDER BY id LIMIT 1`);
    soldOut = z.rows[0].id;
  });

  afterAll(async () => {
    if (guestCarts.length) await db.delete(schema.carts).where(inArray(schema.carts.id, guestCarts));
    // Deleting the test user cascades to its cart (FK ON DELETE CASCADE).
    await db.delete(authUsers).where(like(authUsers.email, `${EMAIL_PREFIX}%@example.com`));
    await db.$client.end();
  });

  it("creates exactly one user cart under concurrent requests", async () => {
    // e.g. router.replace + router.refresh after sign-in render the page twice at once.
    const ids = await Promise.all(Array.from({ length: 6 }, () => ensureUserCart(db, userId)));
    expect(new Set(ids).size).toBe(1);
  });

  it("adds duplicate variants together and moves new ones", async () => {
    const userCart = await ensureUserCart(db, userId);
    expect(await ensureUserCart(db, userId)).toBe(userCart); // idempotent
    await addLine(db, userCart, a, 2);

    const guest = await newGuest();
    await addLine(db, guest, a, 3);
    await addLine(db, guest, b, 1);

    await mergeGuestCart(db, guest, userId);
    expect(await qtyOf(userCart)).toEqual({ [a]: 5, [b]: 1 });
    expect(await findGuestCart(db, guest)).toBeNull(); // guest cart removed
  });

  it("is safe to run twice (no double counting)", async () => {
    const userCart = await ensureUserCart(db, userId);
    const before = await qtyOf(userCart);
    const guest = await newGuest();
    await addLine(db, guest, b, 2);
    await Promise.all([mergeGuestCart(db, guest, userId), mergeGuestCart(db, guest, userId)]);
    await mergeGuestCart(db, guest, userId);
    expect(await qtyOf(userCart)).toEqual({ ...before, [b]: before[b] + 2 });
  });

  it("caps a merged line at 99", async () => {
    const userCart = await ensureUserCart(db, userId);
    await setLineQty(db, userCart, a, 0);
    const guest = await newGuest();
    // Bypass the stock cap on purpose: only the 99 rule is under test here.
    await db.insert(schema.cartItems).values({ cartId: userCart, variantId: a, qty: 60 });
    await db.insert(schema.cartItems).values({ cartId: guest, variantId: a, qty: 70 });
    await mergeGuestCart(db, guest, userId);
    expect((await qtyOf(userCart))[a]).toBe(99);
  });

  it("never merges a cart that belongs to someone (cookie only points at ownerless carts)", async () => {
    const userCart = await ensureUserCart(db, userId);
    const before = await qtyOf(userCart);
    expect(await findGuestCart(db, userCart)).toBeNull();
    expect(await mergeGuestCart(db, userCart, userId)).toBe(0);
    expect(await qtyOf(userCart)).toEqual(before);
  });

  it("rejects bad cookie values and clamps adds to stock", async () => {
    expect(await findGuestCart(db, "not-a-uuid")).toBeNull();
    expect(await findGuestCart(db, "00000000-0000-4000-8000-000000000000")).toBeNull();

    const guest = await newGuest();
    const [{ stock }] = (await db.execute<{ stock: number }>(sql`SELECT stock FROM product_variants WHERE id = ${b}`)).rows;
    const r = await addLine(db, guest, b, Math.min(99, stock + 5));
    expect(r).toMatchObject({ ok: true, qty: Math.min(99, stock), clamped: true });
    expect(await addLine(db, guest, soldOut, 1)).toEqual({ ok: false, reason: "out_of_stock" });
    expect(await setLineQty(db, guest, b, 1)).toBe(1);
    expect(await setLineQty(db, guest, b, 0)).toBe(0);
    expect(await qtyOf(guest)).toEqual({});
  });
});
