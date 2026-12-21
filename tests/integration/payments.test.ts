/**
 * Phase 5 exit criteria (plan §3, «заавал тестүүд»), run against the real database with an
 * in-memory Verify.MN (FakeVerify): the exact checkout / markPaid / callback / cron code.
 * Uses its own throwaway category, product and two @example.com users; cleans up after.
 * Needs E2E_BASE_URL only to create the users through Neon Auth.
 */
import { config } from "dotenv";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { authUsers } from "@/db/auth-schema";
import { createDb, schema } from "@/db/client";
import { VerifyError } from "@/lib/verifymn/errors";
import { signatureHeader } from "@/lib/verifymn/signature";
import { handleQpayCallback, markPaid, placeOrder, reconcile, type CheckoutInput, type Deps } from "@/server/payments-core";
import { FakeVerify } from "./fake-verify";

config({ path: ".env.local", quiet: true });

const BASE = process.env.E2E_BASE_URL;
const RUN = `${Date.now()}`;
const EMAIL_PREFIX = "pay-int-";
const SECRET = "test-callback-secret";
const d = BASE ? describe : describe.skip;

d("payments (phase 5)", () => {
  const db = createDb(process.env.DATABASE_URL!);
  let fake: FakeVerify;
  let alerts: string[];
  let deps: Deps;
  const users: { id: string; email: string }[] = [];
  let categoryId: number;
  let productId: number;
  let v1: number; // stock reset per test
  let v2: number;

  const stock = async (id: number) => (await db.select({ s: schema.productVariants.stock }).from(schema.productVariants).where(eq(schema.productVariants.id, id)))[0].s;
  const setStock = (id: number, s: number) => db.update(schema.productVariants).set({ stock: s }).where(eq(schema.productVariants.id, id));
  const order = async (id: number) => (await db.select().from(schema.orders).where(eq(schema.orders.id, id)))[0];
  const payment = async (orderId: number) => (await db.select().from(schema.payments).where(eq(schema.payments.orderId, orderId)).orderBy(sql`id desc`))[0];
  const paidEvents = async (orderId: number) =>
    (await db.execute<{ n: number }>(sql`SELECT count(*)::int n FROM payment_events WHERE order_id = ${orderId} AND type = 'paid'`)).rows[0].n;
  const paidStatusEvents = async (orderId: number) =>
    (await db.execute<{ n: number }>(sql`SELECT count(*)::int n FROM order_events WHERE order_id = ${orderId} AND status = 'paid'`)).rows[0].n;

  const input = (u: number, lines: { variantId: number; qty: number }[], over: Partial<CheckoutInput> = {}): CheckoutInput => ({
    userId: users[u].id,
    email: users[u].email,
    phone: "99112233",
    lines,
    address: { name: "Тест", phone: "99112233", province: "Улаанбаатар", district: "Хан-Уул", khoroo: "11-р хороо", detail: "Тест байр 1" },
    method: "standard",
    ebarimt: { type: "consumer" },
    ...over,
  });
  const place = async (u: number, lines: { variantId: number; qty: number }[], over?: Partial<CheckoutInput>) => {
    const r = await placeOrder(deps, input(u, lines, over));
    if (!r.ok) throw new Error(`placeOrder failed: ${r.error}`);
    return r.orderId;
  };
  const callbackUrl = (orderId: number, invoiceId: string) =>
    `https://shop.test/api/verify/qpay/callback?order=${orderId}&invoiceId=${encodeURIComponent(invoiceId)}&status=PAID&amount=1&paidAt=2026-12-18T00%3A00%3A00.000Z`;
  const signed = (url: string, t = Math.floor(Date.now() / 1000), secret = SECRET) => {
    const pq = url.slice(url.indexOf("/", 8));
    return signatureHeader(secret, t, pq);
  };

  beforeAll(async () => {
    for (const label of ["a", "b"]) {
      const email = `${EMAIL_PREFIX}${label}-${RUN}@example.com`;
      const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE! },
        body: JSON.stringify({ name: `Pay ${label}`, email, password: `Pw-${crypto.randomUUID()}` }),
      });
      expect(res.status).toBe(200);
      users.push({ id: ((await res.json()) as { user: { id: string } }).user.id, email });
    }
    const [c] = await db.insert(schema.categories).values({ slug: `zz-test-pay-${RUN}`, name: "Тест" }).returning();
    categoryId = c.id;
    const [p] = await db
      .insert(schema.products)
      .values({ slug: `zz-test-pay-${RUN}`, name: "Тест бараа", categoryId, status: "active" })
      .returning();
    productId = p.id;
    const vs = await db
      .insert(schema.productVariants)
      .values([
        { productId, sku: `ZZ-PAY-${RUN}-1`, size: "S", priceMnt: 10_000, stock: 1 },
        { productId, sku: `ZZ-PAY-${RUN}-2`, size: "M", priceMnt: 20_000, stock: 5 },
      ])
      .returning();
    [v1, v2] = vs.map((v) => v.id);
  });

  beforeEach(async () => {
    fake = new FakeVerify();
    alerts = [];
    deps = { db, verify: fake, appUrl: "https://shop.test", vatEnabled: true, alert: (m) => alerts.push(m), sleep: async () => {} };
    // Clean slate per test: no pending orders for the test users, known stock.
    const ids = users.map((u) => u.id);
    const os = await db.select({ id: schema.orders.id }).from(schema.orders).where(inArray(schema.orders.userId, ids));
    if (os.length) {
      const oids = os.map((o) => o.id);
      await db.delete(schema.ebarimtReceipts).where(inArray(schema.ebarimtReceipts.orderId, oids));
      await db.delete(schema.paymentEvents).where(inArray(schema.paymentEvents.orderId, oids));
      await db.delete(schema.payments).where(inArray(schema.payments.orderId, oids));
      await db.delete(schema.emailOutbox).where(inArray(schema.emailOutbox.orderId, oids));
      await db.delete(schema.orders).where(inArray(schema.orders.id, oids));
    }
    await setStock(v1, 1);
    await setStock(v2, 5);
  });

  afterAll(async () => {
    const ids = users.map((u) => u.id);
    if (ids.length) {
      const os = await db.select({ id: schema.orders.id }).from(schema.orders).where(inArray(schema.orders.userId, ids));
      const oids = os.map((o) => o.id);
      if (oids.length) {
        await db.delete(schema.ebarimtReceipts).where(inArray(schema.ebarimtReceipts.orderId, oids));
      await db.delete(schema.paymentEvents).where(inArray(schema.paymentEvents.orderId, oids));
        await db.delete(schema.payments).where(inArray(schema.payments.orderId, oids));
        await db.delete(schema.emailOutbox).where(inArray(schema.emailOutbox.orderId, oids));
        await db.delete(schema.orders).where(inArray(schema.orders.id, oids));
      }
      await db.delete(authUsers).where(inArray(authUsers.id, ids));
    }
    await db.execute(sql`DELETE FROM payment_events WHERE type = 'signature_invalid' AND processed_at > now() - interval '1 hour' AND order_id IS NULL`);
    if (productId) {
      await db.execute(sql`DELETE FROM email_outbox WHERE kind = 'low_stock' AND (payload->>'variantId')::int IN (SELECT id FROM product_variants WHERE product_id = ${productId})`);
      await db.delete(schema.products).where(eq(schema.products.id, productId));
    }
    if (categoryId) await db.delete(schema.categories).where(eq(schema.categories.id, categoryId));
    await db.$client.end();
  });

  it("1. two buyers race for the last unit: exactly one wins", async () => {
    const [a, b] = await Promise.all([placeOrder(deps, input(0, [{ variantId: v1, qty: 1 }])), placeOrder(deps, input(1, [{ variantId: v1, qty: 1 }]))]);
    const wins = [a, b].filter((r) => r.ok);
    const losses = [a, b].filter((r) => !r.ok);
    expect(wins).toHaveLength(1);
    expect(losses).toEqual([{ ok: false, error: "out_of_stock", detail: "Тест бараа" }]);
    expect(await stock(v1)).toBe(0);
  });

  it("2. duplicate callbacks + polling at once → one paid event, one status change", async () => {
    const id = await place(0, [{ variantId: v2, qty: 2 }]);
    const inv = (await payment(id)).invoiceId!;
    fake.pay(inv);
    const url = callbackUrl(id, inv);
    const results = await Promise.all([
      handleQpayCallback(deps, { url, signature: signed(url), secrets: [SECRET] }),
      handleQpayCallback(deps, { url, signature: signed(url), secrets: [SECRET] }),
      markPaid(deps, inv, "poll"),
      markPaid(deps, inv, "cron"),
    ]);
    expect(results.slice(0, 2).map((r) => (r as { status: number }).status)).toEqual([200, 200]);
    expect((await order(id)).status).toBe("paid");
    expect((await payment(id)).status).toBe("paid");
    expect(await paidEvents(id)).toBe(1);
    expect(await paidStatusEvents(id)).toBe(1);
  });

  it("3. bad or stale signature → 401 and nothing changes; amount mismatch → not paid", async () => {
    const id = await place(0, [{ variantId: v2, qty: 1 }]);
    const inv = (await payment(id)).invoiceId!;
    fake.pay(inv);
    const url = callbackUrl(id, inv);
    const now = Math.floor(Date.now() / 1000);
    expect((await handleQpayCallback(deps, { url, signature: signed(url, now, "wrong-secret"), secrets: [SECRET] })).status).toBe(401);
    expect((await handleQpayCallback(deps, { url, signature: signed(url, now - 6 * 60), secrets: [SECRET] })).status).toBe(401);
    expect((await handleQpayCallback(deps, { url: url + "&amount=999", signature: signed(url), secrets: [SECRET] })).status).toBe(401); // tampered query
    expect((await handleQpayCallback(deps, { url, signature: null, secrets: [SECRET] })).status).toBe(401);
    expect((await order(id)).status).toBe("pending");
    // Previous secret still accepted during rotation.
    expect((await handleQpayCallback(deps, { url, signature: signed(url, now, "old"), secrets: [SECRET, "old"] })).status).toBe(200);
    expect((await order(id)).status).toBe("paid");

    const id2 = await place(1, [{ variantId: v2, qty: 1 }]);
    const inv2 = (await payment(id2)).invoiceId!;
    fake.pay(inv2, 1); // paid 1₮ instead of 20,000₮ + shipping
    const url2 = callbackUrl(id2, inv2);
    expect((await handleQpayCallback(deps, { url: url2, signature: signed(url2), secrets: [SECRET] })).status).toBe(200);
    expect((await order(id2)).status).toBe("pending");
    expect((await payment(id2)).status).toBe("amount_mismatch");
    expect(alerts.some((a) => a.includes("дүн зөрлөө"))).toBe(true);
  });

  it("4. no callback: the cron reconcile confirms the payment", async () => {
    const id = await place(0, [{ variantId: v2, qty: 1 }]);
    fake.pay((await payment(id)).invoiceId!);
    const s = await reconcile(deps);
    expect(s.paid).toBeGreaterThanOrEqual(1);
    expect((await order(id)).status).toBe("paid");
  });

  it("5. create times out after Verify made the invoice → retried with the same key and body, one invoice", async () => {
    fake.createFaults = ["timeout-after-create"];
    const id = await place(0, [{ variantId: v2, qty: 1 }]);
    expect(fake.createCalls).toHaveLength(2);
    expect(new Set(fake.createCalls.map((c) => c.key)).size).toBe(1);
    expect(new Set(fake.createCalls.map((c) => c.body)).size).toBe(1);
    expect(fake.invoices.size).toBe(1);
    const p = await payment(id);
    expect(p.status).toBe("open");
    expect(p.invoiceId).toBe([...fake.invoices.keys()][0]);
    expect(JSON.parse(fake.createCalls[0].body)).toEqual({
      amount: 25_000,
      description: `Maison ORD-${id}`,
      callbackUrl: `https://shop.test/api/verify/qpay/callback?order=${id}`,
    });
  });

  it("6. hold expiry restocks; late payment re-reserves or becomes paid_needs_refund", async () => {
    // a) late payment with stock available → paid, stock taken again
    const id = await place(0, [{ variantId: v2, qty: 2 }]);
    expect(await stock(v2)).toBe(3);
    await db.update(schema.orders).set({ holdExpiresAt: new Date(Date.now() - 60_000) }).where(eq(schema.orders.id, id));
    const s = await reconcile(deps);
    expect(s.holdsExpired).toBeGreaterThanOrEqual(1);
    expect((await order(id)).status).toBe("cancelled");
    expect(await stock(v2)).toBe(5);
    fake.pay((await payment(id)).invoiceId!);
    expect(await markPaid(deps, (await payment(id)).invoiceId!, "callback")).toBe("late_paid");
    expect((await order(id)).status).toBe("paid");
    expect(await stock(v2)).toBe(3);

    // b) late payment after the stock is gone → paid_needs_refund, order stays cancelled
    const id2 = await place(1, [{ variantId: v1, qty: 1 }]);
    await db.update(schema.orders).set({ holdExpiresAt: new Date(Date.now() - 60_000) }).where(eq(schema.orders.id, id2));
    await reconcile(deps);
    expect(await stock(v1)).toBe(1);
    await setStock(v1, 0); // someone else bought it
    const inv2 = (await payment(id2)).invoiceId!;
    fake.pay(inv2);
    expect(await markPaid(deps, inv2, "cron")).toBe("needs_refund");
    expect((await order(id2)).status).toBe("cancelled");
    expect((await payment(id2)).status).toBe("paid_needs_refund");
    expect(await stock(v1)).toBe(0);
    expect(alerts.some((a) => a.includes("буцаах"))).toBe(true);
  });

  it("7. Verify down (5xx every time) → create_failed, stock restored, clear error", async () => {
    fake.createFaults = [1, 2, 3].map(() => new VerifyError(503, "UNAVAILABLE", "down"));
    const r = await placeOrder(deps, input(0, [{ variantId: v2, qty: 2 }]));
    expect(r).toEqual({ ok: false, error: "payment_failed" });
    expect(fake.createCalls).toHaveLength(3);
    expect(await stock(v2)).toBe(5);
    const os = await db.select().from(schema.orders).where(eq(schema.orders.userId, users[0].id));
    expect(os.map((o) => [o.status, o.cancelReason])).toEqual([["cancelled", "payment_create_failed"]]);
    expect((await payment(os[0].id)).status).toBe("create_failed");

    // Owner-side problems are not retried and raise an alert.
    fake.createFaults = [new VerifyError(402, "INSUFFICIENT_BALANCE", "balance")];
    fake.createCalls = [];
    const r2 = await placeOrder(deps, input(0, [{ variantId: v2, qty: 1 }]));
    expect(r2).toEqual({ ok: false, error: "payment_unavailable" });
    expect(fake.createCalls).toHaveLength(1);
    expect(alerts.some((a) => a.includes("INSUFFICIENT_BALANCE"))).toBe(true);
    expect(await stock(v2)).toBe(5);
  });

  it("8. same bag again reuses the pending order; a different bag replaces it", async () => {
    const first = await place(0, [{ variantId: v2, qty: 1 }]);
    const again = await placeOrder(deps, input(0, [{ variantId: v2, qty: 1 }]));
    expect(again).toEqual({ ok: true, orderId: first, reused: true });
    expect(await stock(v2)).toBe(4);
    expect(fake.createCalls).toHaveLength(1);

    const other = await place(0, [{ variantId: v2, qty: 2 }]);
    expect(other).not.toBe(first);
    expect((await order(first)).status).toBe("cancelled");
    expect(await stock(v2)).toBe(3);
  });

  it("9. shipping rules and amount limits are enforced on the server", async () => {
    const r = await placeOrder(deps, input(0, [{ variantId: v2, qty: 1 }], { method: "rural" }));
    expect(r).toEqual({ ok: false, error: "shipping_not_allowed" });
    await db.update(schema.products).set({ deliveryZone: "ulaanbaatar_only" }).where(eq(schema.products.id, productId));
    try {
      const r2 = await placeOrder(deps, input(0, [{ variantId: v2, qty: 1 }], { method: "rural", address: { ...input(0, []).address, province: "Орхон" } }));
      expect(r2).toEqual({ ok: false, error: "shipping_not_allowed" });
    } finally {
      await db.update(schema.products).set({ deliveryZone: "all" }).where(eq(schema.products.id, productId));
    }
    // Free standard shipping from 300,000₮; VAT = total / 11.
    await setStock(v2, 20);
    const id = await place(0, [{ variantId: v2, qty: 15 }]);
    const o = await order(id);
    expect([o.subtotalMnt, o.shippingMnt, o.totalMnt, o.taxMnt]).toEqual([300_000, 0, 300_000, 27_273]);
  });
});
