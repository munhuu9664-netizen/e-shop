/**
 * Phase 9: transactional email outbox. Emails are queued in the same transaction as the
 * change they announce, sent once (idempotency key = dedupe key), retried with backoff,
 * never sent to seed/test addresses, and only logged as "sent" after a real send.
 * Real database + FakeVerify + a fake email transport.
 */
import { config } from "dotenv";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { authUsers } from "@/db/auth-schema";
import { createDb, schema } from "@/db/client";
import { advanceOrder, recordRefund } from "@/server/admin-core";
import { EmailSendError, flushOutbox, MAX_ATTEMPTS, resendOrderEmail, type EmailDeps, type EmailMessage } from "@/server/email-core";
import { markPaid, placeOrder, type CheckoutInput, type Deps } from "@/server/payments-core";
import { FakeVerify } from "./fake-verify";

config({ path: ".env.local", quiet: true });

const BASE = process.env.E2E_BASE_URL;
const RUN = `${Date.now()}`;
const d = BASE ? describe : describe.skip;
const ADMIN = "00000000-0000-0000-0000-00000000a0a0";
const BUYER = `buyer-${RUN}@customer.mn`; // deliverable (fake transport: nothing really leaves)

class FakeTransport {
  sent: EmailMessage[] = [];
  fail: EmailSendError | null = null;
  async send(m: EmailMessage) {
    if (this.fail) throw this.fail;
    this.sent.push(m);
    return { id: `re_${this.sent.length}` };
  }
}

d("email outbox (phase 9)", () => {
  const db = createDb(process.env.DATABASE_URL!);
  let fake: FakeVerify;
  let deps: Deps;
  let transport: FakeTransport;
  let emailDeps: EmailDeps;
  let user: { id: string; email: string };
  let categoryId: number;
  let productId: number;
  let vLow: number; // threshold 5
  let vPlenty: number;

  const input = (lines: { variantId: number; qty: number }[], over: Partial<CheckoutInput> = {}): CheckoutInput => ({
    userId: user.id,
    email: BUYER,
    phone: "99112233",
    lines,
    address: { name: "Болд", phone: "99112233", province: "Улаанбаатар", district: "Хан-Уул", khoroo: "11-р хороо", detail: "Тест байр 1" },
    method: "standard",
    ebarimt: { type: "consumer" },
    ...over,
  });
  const pay = async (orderId: number) => {
    const [p] = await db.select().from(schema.payments).where(eq(schema.payments.orderId, orderId));
    fake.pay(p.invoiceId!);
    return markPaid(deps, p.invoiceId!, "poll");
  };
  const paidOrder = async (lines: { variantId: number; qty: number }[], over?: Partial<CheckoutInput>) => {
    const r = await placeOrder(deps, input(lines, over));
    if (!r.ok) throw new Error(`placeOrder: ${r.error}`);
    expect(await pay(r.orderId)).toBe("paid");
    return r.orderId;
  };
  const outbox = (orderId: number) => db.select().from(schema.emailOutbox).where(eq(schema.emailOutbox.orderId, orderId)).orderBy(schema.emailOutbox.id);
  const lowStockRows = () =>
    db.execute<{ id: number; dedupe_key: string }>(sql`SELECT id, dedupe_key FROM email_outbox WHERE kind = 'low_stock' AND (payload->>'variantId')::int IN (${vLow}, ${vPlenty})`);
  /** Flush only this test's rows (the dev database may hold real ones). */
  const flush = async (orderId: number) => flushOutbox(emailDeps, { ids: (await outbox(orderId)).map((r) => r.id) });
  const makeDue = (orderId: number) => db.execute(sql`UPDATE email_outbox SET next_attempt_at = now() WHERE order_id = ${orderId}`);
  const events = async (orderId: number, type: string) =>
    (await db.execute<{ note: string }>(sql`SELECT note FROM order_events WHERE order_id = ${orderId} AND type = ${type} ORDER BY id`)).rows.map((r) => r.note);

  const cleanOrders = async () => {
    const os = await db.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.userId, user.id));
    const oids = os.map((o) => o.id);
    if (oids.length) {
      await db.delete(schema.emailOutbox).where(inArray(schema.emailOutbox.orderId, oids));
      await db.delete(schema.ebarimtReceipts).where(inArray(schema.ebarimtReceipts.orderId, oids));
      await db.delete(schema.refunds).where(inArray(schema.refunds.orderId, oids));
      await db.delete(schema.paymentEvents).where(inArray(schema.paymentEvents.orderId, oids));
      await db.delete(schema.payments).where(inArray(schema.payments.orderId, oids));
      await db.delete(schema.orders).where(inArray(schema.orders.id, oids));
    }
    await db.execute(sql`DELETE FROM email_outbox WHERE kind = 'low_stock' AND (payload->>'variantId')::int IN (${vLow}, ${vPlenty})`);
  };

  beforeAll(async () => {
    const email = `email-int-${RUN}@example.com`;
    const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE! },
      body: JSON.stringify({ name: "Email int", email, password: `Pw-${crypto.randomUUID()}` }),
    });
    expect(res.status).toBe(200);
    user = { id: ((await res.json()) as { user: { id: string } }).user.id, email };
    const [c] = await db.insert(schema.categories).values({ slug: `zz-test-mail-${RUN}`, name: "Тест" }).returning();
    categoryId = c.id;
    const [p] = await db.insert(schema.products).values({ slug: `zz-test-mail-${RUN}`, name: "Тест ваар", categoryId, status: "active" }).returning();
    productId = p.id;
    const vs = await db
      .insert(schema.productVariants)
      .values([
        { productId, sku: `ZZ-MAIL-${RUN}-1`, color: "Хар", priceMnt: 10_000, stock: 8, lowStockThreshold: 5 },
        { productId, sku: `ZZ-MAIL-${RUN}-2`, color: "Цагаан", priceMnt: 25_000, stock: 100, lowStockThreshold: 5 },
      ])
      .returning();
    [vLow, vPlenty] = vs.map((v) => v.id);
  });

  beforeEach(async () => {
    fake = new FakeVerify();
    deps = { db, verify: fake, appUrl: "https://shop.test", vatEnabled: true, alert: () => {}, sleep: async () => {} };
    transport = new FakeTransport();
    emailDeps = { db, transport, adminEmail: "owner@maison.mn", siteUrl: "https://shop.mn" };
    await cleanOrders();
    await db.update(schema.productVariants).set({ stock: 8 }).where(eq(schema.productVariants.id, vLow));
    await db.update(schema.productVariants).set({ stock: 100 }).where(eq(schema.productVariants.id, vPlenty));
  });

  afterAll(async () => {
    if (user) {
      await cleanOrders();
      await db.delete(authUsers).where(eq(authUsers.id, user.id));
    }
    if (productId) await db.delete(schema.products).where(eq(schema.products.id, productId));
    if (categoryId) await db.delete(schema.categories).where(eq(schema.categories.id, categoryId));
    await db.$client.end();
  });

  it("1. an abandoned checkout queues nothing; payment queues one confirmation + low stock, once", async () => {
    const r = await placeOrder(deps, input([{ variantId: vLow, qty: 4 }])); // 8 → 4 held (≤ 5)
    if (!r.ok) throw new Error("placeOrder");
    expect(await outbox(r.orderId)).toHaveLength(0);
    expect((await lowStockRows()).rows).toHaveLength(0); // prompt §10: no alert for a held, unpaid cart

    expect(await pay(r.orderId)).toBe("paid");
    const rows = await outbox(r.orderId);
    expect(rows.map((x) => [x.kind, x.toEmail, x.status])).toEqual([["order_confirmation", BUYER, "pending"]]);
    expect((await lowStockRows()).rows).toHaveLength(1);

    // markPaid again (callback after poll): nothing new.
    const [p] = await db.select().from(schema.payments).where(eq(schema.payments.orderId, r.orderId));
    expect(await markPaid(deps, p.invoiceId!, "callback")).toBe("already");
    expect(await outbox(r.orderId)).toHaveLength(1);
    // A second paid order of the same variant the same day: still one low-stock email.
    await paidOrder([{ variantId: vLow, qty: 1 }]);
    expect((await lowStockRows()).rows).toHaveLength(1);
  });

  it("2. flush sends once with the dedupe key, then logs the real send", async () => {
    const id = await paidOrder([{ variantId: vPlenty, qty: 2 }]);
    expect(await flush(id)).toEqual({ sent: 1, retry: 0, failed: 0, skipped: 0 });
    expect(transport.sent).toHaveLength(1);
    const m = transport.sent[0];
    expect(m.to).toBe(BUYER);
    expect(m.idempotencyKey).toBe(`order_confirmation:${id}`);
    expect(m.subject).toBe(`Захиалга баталгаажлаа — ORD-${id}`);
    expect(m.html).toContain("50,000₮");
    expect(m.html).toContain(`https://shop.mn/account/orders/${id}`);
    const [row] = await outbox(id);
    expect([row.status, row.providerId, row.attempts]).toEqual(["sent", "re_1", 1]);
    expect(await events(id, "email_sent")).toEqual(["order_confirmation"]);
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, id));
    expect(o.confirmationEmailSentAt).not.toBeNull();

    await makeDue(id);
    expect(await flush(id)).toEqual({ sent: 0, retry: 0, failed: 0, skipped: 0 });
    expect(transport.sent).toHaveLength(1);
  });

  it("3. seed/test addresses and a missing Resend key are skipped, never sent", async () => {
    const blocked = await paidOrder([{ variantId: vPlenty, qty: 1 }], { email: `seed-${RUN}@example.com` });
    expect(await flush(blocked)).toMatchObject({ sent: 0, skipped: 1 });
    expect((await outbox(blocked))[0]).toMatchObject({ status: "skipped", lastError: "blocked_recipient" });
    expect(await events(blocked, "email_sent")).toEqual([]);

    const unconfigured = await paidOrder([{ variantId: vPlenty, qty: 1 }]);
    emailDeps = { ...emailDeps, transport: null };
    expect(await flush(unconfigured)).toMatchObject({ skipped: 1 });
    expect((await outbox(unconfigured))[0]).toMatchObject({ status: "skipped", lastError: "not_configured" });
    expect(transport.sent).toHaveLength(0);
  });

  it("4. transient errors retry with backoff; permanent ones fail and are logged", async () => {
    const id = await paidOrder([{ variantId: vPlenty, qty: 1 }]);
    transport.fail = new EmailSendError("resend 503", "retry");
    expect(await flush(id)).toMatchObject({ retry: 1 });
    let [row] = await outbox(id);
    expect([row.status, row.attempts, row.lastError]).toEqual(["pending", 1, "resend 503"]);
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 60_000); // leased / backed off
    expect(await flush(id)).toMatchObject({ retry: 0, sent: 0 }); // not due yet

    await makeDue(id);
    transport.fail = null;
    expect(await flush(id)).toMatchObject({ sent: 1 });

    const other = await paidOrder([{ variantId: vPlenty, qty: 1 }]);
    transport.fail = new EmailSendError("resend 422: invalid from", "permanent");
    expect(await flush(other)).toMatchObject({ failed: 1 });
    [row] = await outbox(other);
    expect(row.status).toBe("failed");
    expect(await events(other, "email_failed")).toEqual(["order_confirmation: resend 422: invalid from"]);

    // Retries stop after MAX_ATTEMPTS.
    const third = await paidOrder([{ variantId: vPlenty, qty: 1 }]);
    transport.fail = new EmailSendError("resend 500", "retry");
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await makeDue(third);
      await flush(third);
    }
    expect((await outbox(third))[0]).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS });

    // "Already sent with this key" at the provider counts as sent.
    const fourth = await paidOrder([{ variantId: vPlenty, qty: 1 }]);
    transport.fail = new EmailSendError("resend 409: invalid_idempotent_request", "duplicate");
    expect(await flush(fourth)).toMatchObject({ sent: 1 });
  });

  it("5. shipped (tracking), delivered and each refund queue their own email", async () => {
    const id = await paidOrder([{ variantId: vPlenty, qty: 2 }]);
    await advanceOrder(db, { orderId: id, to: "processing", adminId: ADMIN });
    await advanceOrder(db, { orderId: id, to: "shipped", carrier: "Өөрийн жолооч", trackingNumber: "T-77", adminId: ADMIN });
    await advanceOrder(db, { orderId: id, to: "delivered", adminId: ADMIN });
    const ebDeps = { db, verify: fake, alert: () => {} };
    expect(await recordRefund(ebDeps, { orderId: id, amountMnt: 20_000, reason: "Гэмтэл", bankReference: `REF-${RUN}-a`, restock: [], adminId: ADMIN })).toMatchObject({ ok: true });
    expect(await recordRefund(ebDeps, { orderId: id, amountMnt: 10_000, reason: "Хүргэлт", bankReference: `REF-${RUN}-b`, restock: [], adminId: ADMIN })).toMatchObject({ ok: true });

    expect((await outbox(id)).map((r) => r.kind)).toEqual(["order_confirmation", "order_shipped", "order_delivered", "order_refunded", "order_refunded"]);
    expect(await flush(id)).toMatchObject({ sent: 5 });
    const byKey = new Map(transport.sent.map((m) => [m.idempotencyKey, m]));
    expect(byKey.get(`order_shipped:${id}`)!.text).toContain("Өөрийн жолооч · T-77");
    const refunds = transport.sent.filter((m) => m.idempotencyKey.startsWith("order_refunded:"));
    // Each refund email keeps the totals as of its own refund (2 × 25,000 + 5,000 shipping = 55,000).
    expect(refunds[0].html).toContain("20,000₮ / 55,000₮");
    expect(refunds[1].html).toContain("10,000₮");
    expect(refunds[1].html).toContain("30,000₮ / 55,000₮");
  });

  it("6. admin resend makes a fresh email with its own key", async () => {
    const id = await paidOrder([{ variantId: vPlenty, qty: 1 }]);
    await flush(id);
    expect(await resendOrderEmail(db, id, "order_confirmation", `admin:${ADMIN}`)).toBe(true);
    expect(await flush(id)).toMatchObject({ sent: 1 });
    expect(transport.sent).toHaveLength(2);
    expect(transport.sent[1].idempotencyKey).toMatch(new RegExp(`^order_confirmation:${id}:manual:\\d+$`));
    expect(await events(id, "email_sent")).toEqual(["order_confirmation", "order_confirmation"]);
    expect(await resendOrderEmail(db, 999_999_999, "order_confirmation", "admin:x")).toBe(false);
  });
});
