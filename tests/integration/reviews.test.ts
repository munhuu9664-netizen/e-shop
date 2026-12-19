/**
 * Phase 7 exit criteria (plan §3): a review on a product from an order that is not delivered
 * is refused; delivered (and partially refunded after delivery) is allowed; one review per
 * product (writing again updates it); ratings are recomputed; deleting an account removes
 * the login and reviews, keeps orders with user_id = NULL and fixes the ratings.
 * Real database; users through the running app's sign-up (E2E_BASE_URL); own product.
 */
import { config } from "dotenv";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authUsers } from "@/db/auth-schema";
import { createDb, schema } from "@/db/client";
import { deleteUserAccount, reviewDisplayName, upsertReview } from "@/server/reviews-core";

config({ path: ".env.local", quiet: true });

const BASE = process.env.E2E_BASE_URL;
const RUN = `${Date.now()}`;
const d = BASE ? describe : describe.skip;
const OPTS = { includeSamples: false };

async function signUp(label: string) {
  const email = `reviews-int-${label}-${RUN}@example.com`;
  const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE! },
    body: JSON.stringify({ name: `Батаа Болд ${label}`, email, password: `Pw-${crypto.randomUUID()}` }),
  });
  expect(res.status).toBe(200);
  return { id: ((await res.json()) as { user: { id: string } }).user.id, email };
}

describe("reviewDisplayName", () => {
  it("shows first name + initial, never the email", () => {
    expect(reviewDisplayName("Батаа Болд")).toBe("Батаа Б.");
    expect(reviewDisplayName("  Сарнай  ")).toBe("Сарнай");
    expect(reviewDisplayName("анар энхтуяа")).toBe("анар Э.");
    expect(reviewDisplayName("")).toBe("Худалдан авагч");
    expect(reviewDisplayName(null)).toBe("Худалдан авагч");
  });
});

d("reviews and account deletion (phase 7)", () => {
  const db = createDb(process.env.DATABASE_URL!);
  let a: { id: string; email: string };
  let b: { id: string; email: string };
  let categoryId: number;
  let productId: number;
  let otherProductId: number;
  const orderIds: number[] = [];

  /** An order of `userId` for the product in the given status (no payment flow needed here). */
  const order = async (userId: string, status: (typeof schema.orderStatus.enumValues)[number], pid = productId) => {
    const [o] = await db
      .insert(schema.orders)
      .values({
        userId,
        email: "x@example.com",
        phone: "99000000",
        status,
        subtotalMnt: 10_000,
        totalMnt: 10_000,
        refundedMnt: status === "partially_refunded" ? 1_000 : status === "refunded" ? 10_000 : 0,
        shippingAddress: { name: "T", phone: "99000000", province: "Улаанбаатар", district: "Хан-Уул", khoroo: "1-р хороо", detail: "Тест" },
      })
      .returning({ id: schema.orders.id });
    orderIds.push(o.id);
    await db.insert(schema.orderItems).values({ orderId: o.id, productId: pid, name: "Тест ваар", sku: "T", unitPriceMnt: 10_000, qty: 1 });
    return o.id;
  };
  const product = async (id = productId) => (await db.select().from(schema.products).where(eq(schema.products.id, id)))[0];
  const review = (userId: string, rating: number, pid = productId, name = "Батаа Болд") =>
    upsertReview(db, { userId, userName: name, productId: pid, rating, title: "Гарчиг", body: "Сайхан" }, OPTS);

  beforeAll(async () => {
    a = await signUp("a");
    b = await signUp("b");
    const [c] = await db.insert(schema.categories).values({ slug: `zz-test-rev-${RUN}`, name: "Тест" }).returning();
    categoryId = c.id;
    const ps = await db
      .insert(schema.products)
      .values([
        { slug: `zz-test-rev-${RUN}`, name: "Тест ваар", categoryId, status: "active" },
        { slug: `zz-test-rev2-${RUN}`, name: "Тест аяга", categoryId, status: "active" },
      ])
      .returning();
    [productId, otherProductId] = ps.map((p) => p.id);
  });

  afterAll(async () => {
    if (orderIds.length) await db.delete(schema.orders).where(inArray(schema.orders.id, orderIds));
    await db.delete(authUsers).where(inArray(authUsers.id, [a?.id, b?.id].filter(Boolean)));
    if (productId) await db.delete(schema.products).where(inArray(schema.products.id, [productId, otherProductId]));
    if (categoryId) await db.delete(schema.categories).where(eq(schema.categories.id, categoryId));
    await db.$client.end();
  });

  it("refuses a review when the order is not delivered (pending, paid, processing, shipped, cancelled, refunded)", async () => {
    for (const status of ["pending", "paid", "processing", "shipped", "cancelled", "refunded"] as const) {
      await order(a.id, status);
      expect(await review(a.id, 5), status).toEqual({ ok: false, error: "not_delivered" });
    }
    // Another user's delivered order does not count either.
    await order(b.id, "delivered");
    expect(await review(a.id, 5)).toEqual({ ok: false, error: "not_delivered" });
    // Delivered, but a different product.
    await order(a.id, "delivered", otherProductId);
    expect(await review(a.id, 5)).toEqual({ ok: false, error: "not_delivered" });
    const [{ n }] = (await db.execute<{ n: number }>(sql`SELECT count(*)::int n FROM reviews WHERE product_id = ${productId}`)).rows;
    expect(n).toBe(0);
  });

  it("allows it once delivered; writing again updates the same review", async () => {
    await order(a.id, "delivered");
    expect(await review(a.id, 2)).toEqual({ ok: true, created: true });
    expect(await review(a.id, 4)).toEqual({ ok: true, created: false });
    const rows = await db.select().from(schema.reviews).where(eq(schema.reviews.productId, productId));
    expect(rows).toHaveLength(1);
    expect([rows[0].rating, rows[0].authorName, rows[0].userId]).toEqual([4, "Батаа Б.", a.id]);
    const p = await product();
    expect([p.ratingAvg, p.ratingCount]).toEqual([4, 1]);
  });

  it("allows partially refunded (after delivery) orders and validates input", async () => {
    await order(b.id, "partially_refunded");
    expect(await review(b.id, 0)).toEqual({ ok: false, error: "invalid_rating" });
    expect(await review(b.id, 6)).toEqual({ ok: false, error: "invalid_rating" });
    expect(await upsertReview(db, { userId: b.id, userName: "Б", productId, rating: 3, title: "x".repeat(121), body: "" }, OPTS)).toEqual({ ok: false, error: "too_long" });
    expect(await review(b.id, 1, productId, "Сарнай")).toEqual({ ok: true, created: true });
    const p = await product();
    expect([p.ratingAvg, p.ratingCount]).toEqual([2.5, 2]); // (4 + 1) / 2
  });

  it("deleting an account removes login + reviews, keeps orders (user_id NULL), fixes ratings", async () => {
    const bOrders = (await db.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.userId, b.id))).map((o) => o.id);
    expect(bOrders.length).toBeGreaterThan(0);
    await db.insert(schema.wishlistItems).values({ userId: b.id, productId });

    expect(await deleteUserAccount(db, b.id, OPTS)).toEqual([productId]);

    expect(await db.select().from(authUsers).where(eq(authUsers.id, b.id))).toHaveLength(0);
    const [{ s }] = (await db.execute<{ s: number }>(sql`SELECT count(*)::int s FROM neon_auth.session WHERE "userId" = ${b.id}`)).rows;
    expect(s).toBe(0);
    expect(await db.select().from(schema.reviews).where(eq(schema.reviews.userId, b.id))).toHaveLength(0);
    expect(await db.select().from(schema.wishlistItems).where(eq(schema.wishlistItems.userId, b.id))).toHaveLength(0);
    const kept = await db.select({ id: schema.orders.id, userId: schema.orders.userId }).from(schema.orders).where(inArray(schema.orders.id, bOrders));
    expect(kept).toHaveLength(bOrders.length);
    expect(kept.every((o) => o.userId === null)).toBe(true);
    const p = await product();
    expect([p.ratingAvg, p.ratingCount]).toEqual([4, 1]); // only A's review is left
  });
});
