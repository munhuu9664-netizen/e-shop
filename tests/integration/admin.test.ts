/**
 * Phase 6 exit criteria (plan §3): the order state machine refuses illegal moves, refunds
 * never exceed what was paid, duplicate bank references are refused, eBarimt retries with
 * the same key, and receipts follow refunds (return + reissue for the rest).
 * Real database + FakeVerify; own category/product/user, cleaned up afterwards.
 */
import { config } from "dotenv";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { authUsers } from "@/db/auth-schema";
import { createDb, schema } from "@/db/client";
import { VerifyError } from "@/lib/verifymn/errors";
import { advanceOrder, recordRefund } from "@/server/admin-core";
import { ensureReceipt, reconcileReceipts } from "@/server/ebarimt-core";
import { markPaid, placeOrder, type CheckoutInput, type Deps } from "@/server/payments-core";
import { FakeVerify } from "./fake-verify";

config({ path: ".env.local", quiet: true });

const BASE = process.env.E2E_BASE_URL;
const RUN = `${Date.now()}`;
const d = BASE ? describe : describe.skip;
const ADMIN = "00000000-0000-0000-0000-00000000a0a0";

d("admin, refunds, eBarimt (phase 6)", () => {
  const db = createDb(process.env.DATABASE_URL!);
  let fake: FakeVerify;
  let alerts: string[];
  let deps: Deps;
  let user: { id: string; email: string };
  let categoryId: number;
  let productId: number;
  let v1: number;
  let v2: number;

  const stock = async (id: number) => (await db.select({ s: schema.productVariants.stock }).from(schema.productVariants).where(eq(schema.productVariants.id, id)))[0].s;
  const order = async (id: number) => (await db.select().from(schema.orders).where(eq(schema.orders.id, id)))[0];
  const receipts = (orderId: number) => db.select().from(schema.ebarimtReceipts).where(eq(schema.ebarimtReceipts.orderId, orderId)).orderBy(schema.ebarimtReceipts.id);
  const items = (orderId: number) => db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, orderId)).orderBy(schema.orderItems.id);

  const input = (lines: { variantId: number; qty: number }[], over: Partial<CheckoutInput> = {}): CheckoutInput => ({
    userId: user.id,
    email: user.email,
    phone: "99112233",
    lines,
    address: { name: "Тест", phone: "99112233", province: "Улаанбаатар", district: "Хан-Уул", khoroo: "11-р хороо", detail: "Тест байр 1" },
    method: "standard",
    ebarimt: { type: "consumer" },
    ...over,
  });

  /** A paid order (through the real checkout + markPaid). */
  const paidOrder = async (lines: { variantId: number; qty: number }[], over?: Partial<CheckoutInput>) => {
    const r = await placeOrder(deps, input(lines, over));
    if (!r.ok) throw new Error(`placeOrder: ${r.error}`);
    const [p] = await db.select().from(schema.payments).where(eq(schema.payments.orderId, r.orderId));
    fake.pay(p.invoiceId!);
    expect(await markPaid(deps, p.invoiceId!, "poll")).toBe("paid");
    return r.orderId;
  };
  /** Lets a claimed-but-unfinished receipt be retried now (skips the 30 s lease). */
  const expireLease = (orderId: number) => db.execute(sql`UPDATE ebarimt_receipts SET updated_at = now() - interval '5 minutes' WHERE order_id = ${orderId}`);

  const cleanOrders = async () => {
    const os = await db.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.userId, user.id));
    const oids = os.map((o) => o.id);
    if (!oids.length) return;
    await db.delete(schema.ebarimtReceipts).where(inArray(schema.ebarimtReceipts.orderId, oids));
    await db.delete(schema.refunds).where(inArray(schema.refunds.orderId, oids));
    await db.delete(schema.paymentEvents).where(inArray(schema.paymentEvents.orderId, oids));
    await db.delete(schema.payments).where(inArray(schema.payments.orderId, oids));
    await db.delete(schema.emailOutbox).where(inArray(schema.emailOutbox.orderId, oids));
    await db.delete(schema.orders).where(inArray(schema.orders.id, oids));
  };

  beforeAll(async () => {
    const email = `admin-int-${RUN}@example.com`;
    const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE! },
      body: JSON.stringify({ name: "Admin int", email, password: `Pw-${crypto.randomUUID()}` }),
    });
    expect(res.status).toBe(200);
    user = { id: ((await res.json()) as { user: { id: string } }).user.id, email };
    const [c] = await db.insert(schema.categories).values({ slug: `zz-test-adm-${RUN}`, name: "Тест" }).returning();
    categoryId = c.id;
    const [p] = await db.insert(schema.products).values({ slug: `zz-test-adm-${RUN}`, name: "Тест сандал", categoryId, status: "active" }).returning();
    productId = p.id;
    const vs = await db
      .insert(schema.productVariants)
      .values([
        { productId, sku: `ZZ-ADM-${RUN}-1`, color: "Хар", size: "S", priceMnt: 10_000, stock: 50 },
        { productId, sku: `ZZ-ADM-${RUN}-2`, color: "Цагаан", size: "M", priceMnt: 25_000, stock: 50 },
      ])
      .returning();
    [v1, v2] = vs.map((v) => v.id);
  });

  beforeEach(async () => {
    fake = new FakeVerify();
    alerts = [];
    deps = { db, verify: fake, appUrl: "https://shop.test", vatEnabled: true, alert: (m) => alerts.push(m), sleep: async () => {} };
    await cleanOrders();
  });

  afterAll(async () => {
    if (user) {
      await cleanOrders();
      await db.delete(authUsers).where(eq(authUsers.id, user.id));
    }
    if (productId) {
      await db.execute(sql`DELETE FROM email_outbox WHERE kind = 'low_stock' AND (payload->>'variantId')::int IN (SELECT id FROM product_variants WHERE product_id = ${productId})`);
      await db.delete(schema.products).where(eq(schema.products.id, productId));
    }
    if (categoryId) await db.delete(schema.categories).where(eq(schema.categories.id, categoryId));
    await db.$client.end();
  });

  it("1. state machine: only paid → processing → shipped (tracking) → delivered", async () => {
    const pending = await placeOrder(deps, input([{ variantId: v1, qty: 1 }]));
    if (!pending.ok) throw new Error("placeOrder");
    // pending → processing / shipped: refused (only markPaid moves pending forward).
    expect(await advanceOrder(db, { orderId: pending.orderId, to: "processing", adminId: ADMIN })).toEqual({ ok: false, error: "invalid_transition" });
    expect(await advanceOrder(db, { orderId: pending.orderId, to: "shipped", carrier: "x", trackingNumber: "y", adminId: ADMIN })).toEqual({ ok: false, error: "invalid_transition" });
    // "paid" is not even a target the admin API accepts (type-level), and a skip is refused:
    const id = await paidOrder([{ variantId: v2, qty: 1 }]);
    expect(await advanceOrder(db, { orderId: id, to: "shipped", carrier: "x", trackingNumber: "y", adminId: ADMIN })).toEqual({ ok: false, error: "invalid_transition" });
    expect(await advanceOrder(db, { orderId: id, to: "delivered", adminId: ADMIN })).toEqual({ ok: false, error: "invalid_transition" });
    expect(await advanceOrder(db, { orderId: id, to: "processing", adminId: ADMIN })).toEqual({ ok: true });
    expect(await advanceOrder(db, { orderId: id, to: "processing", adminId: ADMIN })).toEqual({ ok: false, error: "invalid_transition" });
    expect(await advanceOrder(db, { orderId: id, to: "shipped", carrier: " ", trackingNumber: "T1", adminId: ADMIN })).toEqual({ ok: false, error: "tracking_required" });
    expect(await advanceOrder(db, { orderId: id, to: "shipped", carrier: "Өөрийн жолооч", trackingNumber: "T-1", adminId: ADMIN })).toEqual({ ok: true });
    expect(await advanceOrder(db, { orderId: id, to: "delivered", adminId: ADMIN })).toEqual({ ok: true });
    const o = await order(id);
    expect([o.status, o.carrier, o.trackingNumber]).toEqual(["delivered", "Өөрийн жолооч", "T-1"]);
    const ev = await db.execute<{ status: string; actor: string }>(sql`SELECT status, actor FROM order_events WHERE order_id = ${id} AND type = 'status_changed' ORDER BY id`);
    // (creation is logged as type "created"; status changes follow)
    expect(ev.rows.map((r) => r.status)).toEqual(["paid", "processing", "shipped", "delivered"]);
    expect(ev.rows.slice(1).every((r) => r.actor === `admin:${ADMIN}`)).toBe(true);
  });

  it("2. eBarimt: issued once with lines + shipping, lottery only in the first response", async () => {
    const id = await paidOrder([{ variantId: v1, qty: 2 }, { variantId: v2, qty: 1 }], { ebarimt: { type: "consumer", consumerNo: "12345678" } });
    const r1 = await ensureReceipt(deps, id, { interactive: true });
    expect(r1.state).toBe("issued");
    if (r1.state !== "issued") return;
    expect(r1.fresh).toBe(true);
    expect(r1.receipt.lottery).toMatch(/^AB /);
    expect(r1.receipt.amount).toBe(50_000); // 45,000 + 5,000 shipping
    const body = JSON.parse(fake.issueCalls[0].body);
    expect(Object.keys(body)).toEqual(["amount", "consumerNo", "items", "paymentCode"]);
    expect(body.items.at(-1)).toEqual({ name: "Хүргэлт", qty: 1, unitPrice: 5_000 });
    expect(body.items[0].name).toBe("Тест сандал (Хар, S)");
    // Later visits: no new API call, nothing to show but the ddtd.
    const r2 = await ensureReceipt(deps, id, { interactive: true });
    expect(r2.state === "issued" && r2.receipt.lottery).toBe(null);
    expect(fake.issueCalls).toHaveLength(1);
    // Nothing about the lottery is stored: the table has no such column at all.
    const cols = await db.execute<{ column_name: string }>(sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'ebarimt_receipts'`);
    expect(cols.rows.map((c) => c.column_name)).not.toEqual(expect.arrayContaining(["lottery"]));
    expect(cols.rows.map((c) => c.column_name)).not.toContain("qr_data");
  });

  it("3. RESULT_UNKNOWN → same key + same body; a replay while the customer waits → return + reissue", async () => {
    const id = await paidOrder([{ variantId: v1, qty: 1 }]);
    fake.issueFaults = ["unknown-after-issue"];
    expect((await ensureReceipt(deps, id, { interactive: true })).state).toBe("pending");
    // Cron retries too early: lease still held → no second call.
    expect((await ensureReceipt(deps, id, { interactive: false })).state).toBe("pending");
    expect(fake.issueCalls).toHaveLength(1);
    await expireLease(id);
    const r = await ensureReceipt(deps, id, { interactive: true });
    expect(r.state).toBe("issued");
    const [k1, k1again, k2] = fake.issueCalls;
    expect(k1again).toEqual(k1); // byte-identical retry
    expect(k2.key).toBe(`order-${id}-ebarimt-2`);
    expect(fake.returnCalls).toHaveLength(1); // the replayed receipt was returned
    expect(r.state === "issued" && r.receipt.lottery).toMatch(/^AB /);
    const rs = await receipts(id);
    expect(rs.map((x) => x.status)).toEqual(["returned", "issued"]);
    expect(fake.issuedReceipts()).toHaveLength(1);
  });

  it("4. concurrent viewers: exactly one receipt request", async () => {
    const id = await paidOrder([{ variantId: v2, qty: 1 }]);
    const rs = await Promise.all([1, 2, 3, 4].map(() => ensureReceipt(deps, id, { interactive: true })));
    expect(fake.issueCalls).toHaveLength(1);
    expect(rs.filter((r) => r.state === "issued" && r.fresh)).toHaveLength(1);
    expect((await receipts(id)).length).toBe(1);
  });

  it("5. refunds: ≤ remaining, unique bank reference, restock, receipt returned and reissued for the rest", async () => {
    const id = await paidOrder([{ variantId: v1, qty: 2 }, { variantId: v2, qty: 1 }]); // 50,000
    await ensureReceipt(deps, id, { interactive: true });
    const before = await stock(v1);
    const [it1] = await items(id);
    const base = { orderId: id, reason: "Нэг ширхэг гэмтэлтэй", adminId: ADMIN, restock: [] as { itemId: number; qty: number }[] };

    expect(await recordRefund(deps, { ...base, amountMnt: 50_001, bankReference: `R-${RUN}-x` })).toEqual({ ok: false, error: "amount_exceeds" });
    expect(await recordRefund(deps, { ...base, amountMnt: 0, bankReference: `R-${RUN}-x` })).toEqual({ ok: false, error: "amount_invalid" });
    expect(await recordRefund(deps, { ...base, amountMnt: 10_000, bankReference: `R-${RUN}-1`, restock: [{ itemId: it1.id, qty: 3 }] })).toEqual({ ok: false, error: "bad_restock" });

    const r1 = await recordRefund(deps, { ...base, amountMnt: 10_000, bankReference: `R-${RUN}-1`, restock: [{ itemId: it1.id, qty: 1 }] });
    expect(r1).toMatchObject({ ok: true, status: "paid", refundedMnt: 10_000 }); // not delivered yet → keeps fulfilling
    expect(await stock(v1)).toBe(before + 1);
    expect(await recordRefund(deps, { ...base, amountMnt: 5_000, bankReference: `R-${RUN}-1` })).toEqual({ ok: false, error: "duplicate_reference" });

    // Old receipt returned, new one for 40,000 as one line.
    let rs = await receipts(id);
    expect(rs.map((x) => [x.status, x.amountMnt])).toEqual([["returned", 50_000], ["issued", 40_000]]);
    expect(JSON.parse(fake.issueCalls.at(-1)!.body).name).toContain("буцаалтын дараах үлдэгдэл");

    // The rest, then nothing more.
    const r2 = await recordRefund(deps, { ...base, amountMnt: 40_000, bankReference: `R-${RUN}-2`, restock: [{ itemId: it1.id, qty: 1 }] });
    expect(r2).toMatchObject({ ok: true, status: "refunded", refundedMnt: 50_000 });
    expect(await recordRefund(deps, { ...base, amountMnt: 1, bankReference: `R-${RUN}-3` })).toEqual({ ok: false, error: "not_refundable" });
    rs = await receipts(id);
    expect(rs.every((x) => x.status === "returned")).toBe(true);
    expect(fake.issuedReceipts()).toHaveLength(0);
    expect((await items(id))[0].restockedQty).toBe(2);
  });

  it("6. two admins refund at once: the total never exceeds what was paid", async () => {
    const id = await paidOrder([{ variantId: v2, qty: 2 }]); // 55,000
    const rs = await Promise.all(
      [1, 2].map((n) => recordRefund(deps, { orderId: id, amountMnt: 30_000, reason: "x", bankReference: `RACE-${RUN}-${n}`, restock: [], adminId: ADMIN })),
    );
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.find((r) => !r.ok)).toEqual({ ok: false, error: "amount_exceeds" });
    expect((await order(id)).refundedMnt).toBe(30_000);
  });

  it("7. pending orders cannot be refunded; a late-paid cancelled order can (no restock)", async () => {
    const p = await placeOrder(deps, input([{ variantId: v1, qty: 1 }]));
    if (!p.ok) throw new Error("placeOrder");
    expect(await recordRefund(deps, { orderId: p.orderId, amountMnt: 100, reason: "x", bankReference: `P-${RUN}`, restock: [], adminId: ADMIN })).toEqual({ ok: false, error: "not_refundable" });
    // Make it a paid_needs_refund case: cancelled order, payment flagged.
    await db.execute(sql`UPDATE orders SET status = 'cancelled' WHERE id = ${p.orderId}`);
    await db.execute(sql`UPDATE payments SET status = 'paid_needs_refund' WHERE order_id = ${p.orderId}`);
    const [it] = await items(p.orderId);
    expect(await recordRefund(deps, { orderId: p.orderId, amountMnt: 15_000, reason: "x", bankReference: `L-${RUN}`, restock: [{ itemId: it.id, qty: 1 }], adminId: ADMIN })).toEqual({ ok: false, error: "bad_restock" });
    expect(await recordRefund(deps, { orderId: p.orderId, amountMnt: 15_000, reason: "Нөөц дууссан", bankReference: `L-${RUN}`, restock: [], adminId: ADMIN })).toMatchObject({ ok: true, status: "cancelled" });
    expect(fake.issueCalls).toHaveLength(0); // never a receipt for money that went back
  });

  it("8. cron: owner-fixable error alerts once, retries with the same key, then issues", async () => {
    const id = await paidOrder([{ variantId: v1, qty: 1 }]);
    await db.execute(sql`UPDATE orders SET paid_at = now() - interval '20 minutes' WHERE id = ${id}`);
    fake.issueFaults = [new VerifyError(409, "SETTINGS_INCOMPLETE", "settings"), new VerifyError(402, "INSUFFICIENT_BALANCE", "balance")];
    await reconcileReceipts(deps);
    expect(alerts.filter((a) => a.includes("eBarimt"))).toHaveLength(1);
    await expireLease(id);
    await reconcileReceipts(deps);
    expect(alerts.filter((a) => a.includes("eBarimt"))).toHaveLength(1); // not on every run
    await expireLease(id);
    const s = await reconcileReceipts(deps);
    expect(s.issued).toBeGreaterThanOrEqual(1);
    const mine = fake.issueCalls.filter((c) => c.key.startsWith(`order-${id}-`));
    expect(new Set(mine.map((c) => c.key))).toEqual(new Set([`order-${id}-ebarimt-1`]));
    expect(new Set(mine.map((c) => c.body)).size).toBe(1);
    expect((await receipts(id)).map((r) => r.status)).toEqual(["issued"]);
  });

  it("9. VALIDATION_FAILED → failed, admin alerted, cron stops", async () => {
    const id = await paidOrder([{ variantId: v2, qty: 1 }]);
    fake.issueFaults = [new VerifyError(400, "VALIDATION_FAILED", "bad")];
    expect((await ensureReceipt(deps, id, { interactive: true })).state).toBe("failed");
    expect(alerts.some((a) => a.includes("eBarimt"))).toBe(true);
    await db.execute(sql`UPDATE orders SET paid_at = now() - interval '20 minutes' WHERE id = ${id}`);
    const calls = fake.issueCalls.length;
    await reconcileReceipts(deps);
    expect(fake.issueCalls.filter((c) => c.key.startsWith(`order-${id}-`))).toHaveLength(calls);
  });
});
