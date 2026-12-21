// Checkout, payment and order-state logic (plan §1.3–1.7). Takes the db and the Verify.MN
// client as parameters (no "server-only", no next/*), so integration tests run the exact
// code paths against a fake client: timeouts, 5xx, concurrent callbacks, late payments.
import { createHash } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import type { ShippingAddress } from "@/db/schema";
import { QPAY_MAX_AMOUNT_MNT, QPAY_MIN_AMOUNT_MNT, STOCK_HOLD_MINUTES, STORE_NAME, type ShippingMethod } from "@/lib/constants";
import { allowedMethods, includedVat, shippingCost } from "@/lib/shipping";
import { VerifyError, isVerifyError } from "@/lib/verifymn/errors";
import { rawPathAndQuery, SIGNATURE_HEADER, verifyCallbackSignature } from "@/lib/verifymn/signature";
import type { CreateInvoiceBody, VerifyClient } from "@/lib/verifymn/types";
import { reconcileReceipts } from "./ebarimt-core";
import { enqueueLowStock, enqueueOrderEmail } from "./email-core";

export { SIGNATURE_HEADER };

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Exec = Db | Tx;
type Source = "checkout" | "callback" | "poll" | "cron" | "admin";

export type Deps = {
  db: Db;
  verify: VerifyClient;
  /** Public origin for callbackUrl; live mode only sends it when it is https (docs). */
  appUrl?: string | null;
  vatEnabled: boolean;
  /** Owner-facing alert (logged + emailed to ADMIN_ALERT_EMAIL). */
  alert?: (message: string) => void;
  /** Called after a transaction queued emails (the app sends them after the response). */
  onEmailQueued?: () => void;
  sleep?: (ms: number) => Promise<void>;
};

async function rows<T>(x: Exec, q: SQL): Promise<T[]> {
  return (await x.execute(q)).rows as T[];
}
const sleepReal = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const orderNumber = (id: number) => `ORD-${id}`;
export const invoiceDescription = (orderId: number) => `${STORE_NAME} ${orderNumber(orderId)}`;

async function paymentEvent(x: Exec, e: { invoiceId?: string | null; orderId?: number | null; source: Source; type: string; error?: string | null }) {
  await x.execute(sql`
    INSERT INTO payment_events (invoice_id, order_id, source, type, error)
    VALUES (${e.invoiceId ?? null}, ${e.orderId ?? null}, ${e.source}, ${e.type}, ${e.error ?? null})`);
}

async function orderEvent(x: Exec, orderId: number, e: { status?: string | null; type: string; note?: string | null; actor: string }) {
  await x.execute(sql`
    INSERT INTO order_events (order_id, status, type, note, actor)
    VALUES (${orderId}, ${e.status ?? null}::order_status, ${e.type}, ${e.note ?? null}, ${e.actor})`);
}

// ---------------------------------------------------------------------------
// Rate limiting (Postgres, fixed window, one atomic upsert)
// ---------------------------------------------------------------------------
export async function rateLimit(db: Db, key: string, limit: number, windowSec: number): Promise<boolean> {
  const [r] = await rows<{ count: number }>(
    db,
    sql`
    INSERT INTO rate_limits (key, window_start, count)
    VALUES (${key}, to_timestamp(floor(extract(epoch FROM now()) / ${windowSec}::int) * ${windowSec}::int), 1)
    ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
    RETURNING count`,
  );
  return r.count <= limit;
}

// ---------------------------------------------------------------------------
// Cancel (restock). Only pending orders; everything else goes through refunds (phase 6).
// ---------------------------------------------------------------------------
async function cancelOrderTx(tx: Tx, orderId: number, reason: string, actor: string): Promise<boolean> {
  const [o] = await rows<{ status: string }>(tx, sql`SELECT status FROM orders WHERE id = ${orderId} FOR UPDATE`);
  if (!o || o.status !== "pending") return false;
  await tx.execute(sql`
    UPDATE product_variants v SET stock = v.stock + (oi.qty - oi.restocked_qty)
    FROM order_items oi
    WHERE oi.order_id = ${orderId} AND oi.variant_id = v.id AND oi.qty > oi.restocked_qty`);
  await tx.execute(sql`UPDATE order_items SET restocked_qty = qty WHERE order_id = ${orderId}`);
  await tx.execute(sql`UPDATE orders SET status = 'cancelled', cancel_reason = ${reason}, updated_at = now() WHERE id = ${orderId}`);
  await orderEvent(tx, orderId, { status: "cancelled", type: "status_changed", note: reason, actor });
  return true;
}

export async function cancelPendingOrder(db: Db, orderId: number, reason: string, actor: string): Promise<boolean> {
  return db.transaction((tx) => cancelOrderTx(tx, orderId, reason, actor));
}

// ---------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------
export type CheckoutInput = {
  userId: string;
  email: string;
  phone: string;
  lines: { variantId: number; qty: number }[];
  address: ShippingAddress;
  method: ShippingMethod;
  ebarimt: { type: "consumer" | "business"; regNo?: string | null; consumerNo?: string | null };
};

export type CheckoutError =
  | "empty_cart"
  | "unavailable"
  | "out_of_stock"
  | "shipping_not_allowed"
  | "amount_range"
  | "payment_unavailable"
  | "payment_failed";

export type PlaceResult = { ok: true; orderId: number; reused: boolean } | { ok: false; error: CheckoutError; detail?: string };

class OutOfStock extends Error {
  constructor(readonly productName: string) {
    super("out_of_stock");
  }
}

type VariantRow = {
  id: number;
  price_mnt: number;
  stock: number;
  sku: string;
  color: string | null;
  size: string | null;
  product_id: number;
  name: string;
  delivery_zone: "all" | "ulaanbaatar_only";
  image: string | null;
};

export function cartHash(lines: { variantId: number; qty: number }[], method: string, province: string): string {
  const key = [...lines]
    .sort((a, b) => a.variantId - b.variantId)
    .map((l) => `${l.variantId}:${l.qty}`)
    .join(",");
  return createHash("sha256").update(`${key}|${method}|${province}`).digest("hex");
}

type Reserved = { orderId: number; paymentId: number; idempotencyKey: string; amount: number; reused: boolean };

export async function placeOrder(deps: Deps, input: CheckoutInput): Promise<PlaceResult> {
  // Merge duplicate variants (defensive; the cart is already unique per variant).
  const merged = new Map<number, number>();
  for (const l of input.lines) if (l.qty > 0) merged.set(l.variantId, (merged.get(l.variantId) ?? 0) + l.qty);
  const lines = [...merged].map(([variantId, qty]) => ({ variantId, qty }));
  if (lines.length === 0) return { ok: false, error: "empty_cart" };

  let reserved: Reserved;
  try {
    const r = await deps.db.transaction(async (tx): Promise<Reserved | PlaceResult> => {
      // One checkout at a time per user (plan §1.6).
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.userId}))`);

      const ids = lines.map((l) => l.variantId);
      const vs = await rows<VariantRow>(
        tx,
        sql`
        SELECT v.id, v.price_mnt, v.stock, v.sku, v.color, v.size, p.id AS product_id, p.name, p.delivery_zone,
               (SELECT m.url FROM product_media m WHERE m.product_id = p.id AND m.type = 'image' ORDER BY m.position, m.id LIMIT 1) AS image
        FROM product_variants v JOIN products p ON p.id = v.product_id AND p.status = 'active'
        WHERE v.id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`,
      );
      const byId = new Map(vs.map((v) => [v.id, v]));
      if (lines.some((l) => !byId.has(l.variantId))) return { ok: false, error: "unavailable" };

      const ubOnly = vs.some((v) => v.delivery_zone === "ulaanbaatar_only");
      if (!allowedMethods(input.address.province, ubOnly).includes(input.method)) return { ok: false, error: "shipping_not_allowed" };

      const subtotal = lines.reduce((n, l) => n + byId.get(l.variantId)!.price_mnt * l.qty, 0);
      const shipping = shippingCost(input.method, subtotal);
      const total = subtotal + shipping;
      if (total < QPAY_MIN_AMOUNT_MNT || total > QPAY_MAX_AMOUNT_MNT) return { ok: false, error: "amount_range" };

      const hash = cartHash(lines, input.method, input.address.province);
      const [same] = await rows<{ id: number; payment_id: number; idempotency_key: string; amount_mnt: number }>(
        tx,
        sql`
        SELECT o.id, p.id AS payment_id, p.idempotency_key, p.amount_mnt
        FROM orders o JOIN payments p ON p.order_id = o.id AND p.status IN ('creating', 'open')
        WHERE o.user_id = ${input.userId} AND o.status = 'pending' AND o.cart_hash = ${hash} AND o.hold_expires_at > now()
        ORDER BY o.id DESC LIMIT 1`,
      );
      if (same) return { orderId: same.id, paymentId: same.payment_id, idempotencyKey: same.idempotency_key, amount: same.amount_mnt, reused: true };

      // A different bag: release whatever the previous attempt was holding.
      const stale = await rows<{ id: number }>(tx, sql`SELECT id FROM orders WHERE user_id = ${input.userId} AND status = 'pending' ORDER BY id`);
      for (const o of stale) await cancelOrderTx(tx, o.id, "replaced_by_new_checkout", "customer");

      // Reserve atomically: the WHERE makes overselling impossible under concurrency.
      for (const l of lines) {
        const ok = await rows(tx, sql`UPDATE product_variants SET stock = stock - ${l.qty}::int WHERE id = ${l.variantId} AND stock >= ${l.qty}::int RETURNING id`);
        if (ok.length === 0) throw new OutOfStock(byId.get(l.variantId)!.name);
      }

      const [order] = await rows<{ id: number }>(
        tx,
        sql`
        INSERT INTO orders (user_id, email, phone, status, subtotal_mnt, shipping_mnt, tax_mnt, total_mnt, shipping_address,
                            shipping_method, cart_hash, hold_expires_at, ebarimt_type, ebarimt_reg_no, ebarimt_consumer_no)
        VALUES (${input.userId}, ${input.email}, ${input.phone}, 'pending', ${subtotal}, ${shipping}, ${includedVat(total, deps.vatEnabled)},
                ${total}, ${JSON.stringify(input.address)}::jsonb, ${input.method}::shipping_method, ${hash},
                now() + make_interval(mins => ${STOCK_HOLD_MINUTES}::int), ${input.ebarimt.type}::ebarimt_type,
                ${input.ebarimt.type === "business" ? (input.ebarimt.regNo ?? null) : null},
                ${input.ebarimt.type === "consumer" ? (input.ebarimt.consumerNo ?? null) : null})
        RETURNING id`,
      );
      for (const l of lines) {
        const v = byId.get(l.variantId)!;
        await tx.execute(sql`
          INSERT INTO order_items (order_id, product_id, variant_id, name, sku, options, image_url, unit_price_mnt, qty)
          VALUES (${order.id}, ${v.product_id}, ${v.id}, ${v.name}, ${v.sku}, ${JSON.stringify({ color: v.color, size: v.size })}::jsonb,
                  ${v.image}, ${v.price_mnt}, ${l.qty})`);
      }
      await orderEvent(tx, order.id, { status: "pending", type: "created", actor: "customer" });
      const key = `order-${order.id}-1`;
      const [pay] = await rows<{ id: number }>(
        tx,
        sql`INSERT INTO payments (order_id, idempotency_key, amount_mnt, status) VALUES (${order.id}, ${key}, ${total}, 'creating') RETURNING id`,
      );
      return { orderId: order.id, paymentId: pay.id, idempotencyKey: key, amount: total, reused: false };
    });
    if ("ok" in r) return r;
    reserved = r;
  } catch (e) {
    if (e instanceof OutOfStock) return { ok: false, error: "out_of_stock", detail: e.productName };
    throw e;
  }

  // Invoice creation happens outside the transaction (network call, plan §1.6).
  if (reserved.reused) {
    const [p] = await rows<{ status: string }>(deps.db, sql`SELECT status FROM payments WHERE id = ${reserved.paymentId}`);
    if (p?.status === "open") return { ok: true, orderId: reserved.orderId, reused: true };
  }
  const created = await createInvoiceForPayment(deps, reserved);
  return created.ok ? { ok: true, orderId: reserved.orderId, reused: reserved.reused } : created;
}

export function invoiceBody(deps: Pick<Deps, "appUrl" | "verify">, orderId: number, amount: number): CreateInvoiceBody {
  const body: CreateInvoiceBody = { amount, description: invoiceDescription(orderId) };
  const base = deps.appUrl?.replace(/\/+$/, "");
  // Docs: callbackUrl must be https; mock mode may call plain http://localhost.
  if (base && (base.startsWith("https://") || deps.verify.mode === "mock")) body.callbackUrl = `${base}/api/verify/qpay/callback?order=${orderId}`;
  return body;
}

const RETRY_DELAYS_MS = [1_000, 2_500];

/**
 * Retry policy (errors.md): timeout/5xx/424/429/IN_PROGRESS → same key, same body.
 * Gives up after 3 tries: payment create_failed, order cancelled, stock restored.
 */
async function createInvoiceForPayment(deps: Deps, r: Reserved): Promise<{ ok: true } | { ok: false; error: CheckoutError }> {
  const sleep = deps.sleep ?? sleepReal;
  const body = invoiceBody(deps, r.orderId, r.amount);
  let lastError: VerifyError | null = null;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      const inv = await deps.verify.createInvoice(body, r.idempotencyKey, { timeoutMs: 8_000 });
      await deps.db.execute(sql`
        UPDATE payments SET status = 'open', invoice_id = ${inv.invoiceId}, qr_text = ${inv.qrText}, qr_image = ${inv.qrImage},
               urls = ${JSON.stringify(inv.urls ?? [])}::jsonb, expires_at = ${inv.expiresAt}::timestamptz, error = NULL, updated_at = now()
        WHERE id = ${r.paymentId} AND status = 'creating'`);
      await paymentEvent(deps.db, { invoiceId: inv.invoiceId, orderId: r.orderId, source: "checkout", type: "invoice_created" });
      return { ok: true };
    } catch (e) {
      lastError = isVerifyError(e) ? e : new VerifyError(0, "UNKNOWN", "unexpected error");
      if (!lastError.retryable || attempt === RETRY_DELAYS_MS.length) break;
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
  const err = lastError!;
  await deps.db.transaction(async (tx) => {
    await tx.execute(sql`UPDATE payments SET status = 'create_failed', error = ${err.toLog()}, updated_at = now() WHERE id = ${r.paymentId} AND status = 'creating'`);
    await cancelOrderTx(tx, r.orderId, "payment_create_failed", "system");
    await paymentEvent(tx, { orderId: r.orderId, source: "checkout", type: "create_failed", error: err.toLog() });
  });
  if (err.needsOwner) deps.alert?.(`Verify.MN: нэхэмжлэх үүсгэж чадсангүй — ${err.toLog()}. Төлбөр авах боломжгүй байна (${orderNumber(r.orderId)}).`);
  return { ok: false, error: err.needsOwner ? "payment_unavailable" : "payment_failed" };
}

// ---------------------------------------------------------------------------
// markPaid — the only way into `paid` (callback, polling, cron share it)
// ---------------------------------------------------------------------------
export type MarkPaidResult = "paid" | "late_paid" | "already" | "not_paid" | "expired" | "amount_mismatch" | "needs_refund" | "unknown_invoice";

class NeedsRefund extends Error {}

export async function markPaid(deps: Deps, invoiceId: string, source: Source, opts: { timeoutMs?: number } = {}): Promise<MarkPaidResult> {
  const { db } = deps;
  const [pay] = await rows<{ id: number; order_id: number; status: string; amount_mnt: number }>(
    db,
    sql`SELECT id, order_id, status, amount_mnt FROM payments WHERE invoice_id = ${invoiceId}`,
  );
  if (!pay) return "unknown_invoice";
  if (pay.status !== "open") return "already";

  // Docs: trust the GET, never the callback's query values.
  const inv = await deps.verify.getInvoice(invoiceId, { timeoutMs: opts.timeoutMs ?? 5_000 });
  await db.execute(sql`UPDATE payments SET last_checked_at = now() WHERE id = ${pay.id}`);

  if (inv.status === "OPEN") return "not_paid";
  if (inv.status === "EXPIRED") {
    const ex = await rows(db, sql`UPDATE payments SET status = 'expired', updated_at = now() WHERE id = ${pay.id} AND status = 'open' RETURNING id`);
    if (ex.length) await paymentEvent(db, { invoiceId, orderId: pay.order_id, source, type: "expired" });
    return "expired";
  }
  if (inv.amount !== pay.amount_mnt) {
    const mm = await rows(db, sql`UPDATE payments SET status = 'amount_mismatch', error = ${`paid ${inv.amount}, expected ${pay.amount_mnt}`}, updated_at = now() WHERE id = ${pay.id} AND status = 'open' RETURNING id`);
    if (mm.length) {
      await paymentEvent(db, { invoiceId, orderId: pay.order_id, source, type: "amount_mismatch", error: `paid ${inv.amount}, expected ${pay.amount_mnt}` });
      deps.alert?.(`Төлбөрийн дүн зөрлөө: ${orderNumber(pay.order_id)} — төлсөн ${inv.amount}₮, хүлээсэн ${pay.amount_mnt}₮.`);
    }
    return "amount_mismatch";
  }

  const paidAt = inv.paidAt ?? new Date().toISOString();
  const result = await db.transaction(async (tx): Promise<MarkPaidResult> => {
    // Lock order first, then payment — the same order as cancel, so no deadlocks.
    const [o] = await rows<{ status: string; user_id: string | null }>(tx, sql`SELECT status, user_id FROM orders WHERE id = ${pay.order_id} FOR UPDATE`);
    const [p] = await rows<{ status: string }>(tx, sql`SELECT status FROM payments WHERE id = ${pay.id} FOR UPDATE`);
    if (!o || !p || p.status !== "open") return "already";

    let outcome: MarkPaidResult;
    if (o.status === "pending") {
      outcome = "paid";
    } else if (o.status === "cancelled") {
      // C2: late payment — take the stock again, all or nothing (savepoint).
      try {
        await tx.transaction(async (sp) => {
          const items = await rows<{ variant_id: number | null; qty: number }>(sp, sql`SELECT variant_id, qty FROM order_items WHERE order_id = ${pay.order_id}`);
          for (const it of items) {
            if (it.variant_id === null) throw new NeedsRefund();
            const ok = await rows(sp, sql`UPDATE product_variants SET stock = stock - ${it.qty}::int WHERE id = ${it.variant_id} AND stock >= ${it.qty}::int RETURNING id`);
            if (ok.length === 0) throw new NeedsRefund();
          }
          await sp.execute(sql`UPDATE order_items SET restocked_qty = 0 WHERE order_id = ${pay.order_id}`);
        });
        outcome = "late_paid";
      } catch (e) {
        if (!(e instanceof NeedsRefund)) throw e;
        outcome = "needs_refund";
      }
    } else {
      outcome = "needs_refund"; // already paid through another payment, or refunded
    }

    if (outcome === "needs_refund") {
      await tx.execute(sql`UPDATE payments SET status = 'paid_needs_refund', paid_at = ${paidAt}::timestamptz, updated_at = now() WHERE id = ${pay.id}`);
      await paymentEvent(tx, { invoiceId, orderId: pay.order_id, source, type: "paid_needs_refund", error: "paid but stock/order unavailable" });
      await orderEvent(tx, pay.order_id, { type: "payment_needs_refund", note: invoiceId, actor: "system" });
      return outcome;
    }

    await tx.execute(sql`UPDATE payments SET status = 'paid', paid_at = ${paidAt}::timestamptz, updated_at = now() WHERE id = ${pay.id}`);
    await tx.execute(sql`UPDATE orders SET status = 'paid', paid_at = ${paidAt}::timestamptz, cancel_reason = NULL, updated_at = now() WHERE id = ${pay.order_id}`);
    await orderEvent(tx, pay.order_id, { status: "paid", type: "status_changed", note: outcome === "late_paid" ? "late_payment" : null, actor: "system" });
    await paymentEvent(tx, { invoiceId, orderId: pay.order_id, source, type: "paid" });
    // Emails go out after the response (outbox); committing with the order means none is lost.
    await enqueueOrderEmail(tx, pay.order_id, "order_confirmation");
    await enqueueLowStock(tx, pay.order_id);
    // Bought lines leave the bag.
    if (o.user_id) {
      await tx.execute(sql`
        DELETE FROM cart_items ci USING carts c, order_items oi
        WHERE c.id = ci.cart_id AND c.user_id = ${o.user_id} AND oi.order_id = ${pay.order_id} AND oi.variant_id = ci.variant_id`);
    }
    return outcome;
  });

  if (result === "paid" || result === "late_paid") deps.onEmailQueued?.();
  if (result === "needs_refund") {
    deps.alert?.(`${orderNumber(pay.order_id)} цуцлагдсаны дараа төлөгдсөн ч нөөц хүрэлцэхгүй — мөнгийг буцаах шаардлагатай.`);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Callback (GET from Verify.MN, signed)
// ---------------------------------------------------------------------------
export type CallbackResult = { status: 200 | 400 | 401 | 503; body: string };

export async function handleQpayCallback(
  deps: Deps,
  req: { url: string; signature: string | null; secrets: (string | undefined)[]; nowSec?: number },
): Promise<CallbackResult> {
  const pathAndQuery = rawPathAndQuery(req.url);
  const check = verifyCallbackSignature({ header: req.signature, pathAndQuery, secrets: req.secrets, nowSec: req.nowSec });
  if (!check.ok) {
    // Never log the secret or the full signature; the reason is enough.
    await paymentEvent(deps.db, { source: "callback", type: "signature_invalid", error: check.reason }).catch(() => {});
    return check.reason === "no_secret" ? { status: 503, body: "not configured" } : { status: 401, body: "invalid signature" };
  }
  const q = pathAndQuery.indexOf("?");
  const params = new URLSearchParams(q === -1 ? "" : pathAndQuery.slice(q + 1));
  const invoiceId = params.get("invoiceId");
  if (!invoiceId) return { status: 400, body: "missing invoiceId" };
  try {
    // 3 s budget from Verify: keep the confirming GET short; cron and polling catch up.
    const r = await markPaid(deps, invoiceId, "callback", { timeoutMs: 1_500 });
    if (r === "unknown_invoice") await paymentEvent(deps.db, { invoiceId, source: "callback", type: "unknown_invoice" });
    return { status: 200, body: "ok" };
  } catch (e) {
    const err = isVerifyError(e) ? e.toLog() : "internal";
    await paymentEvent(deps.db, { invoiceId, source: "callback", type: "confirm_failed", error: err }).catch(() => {});
    return { status: 503, body: "retry later" }; // Verify retries after 1, 5, 30 min, 2 h
  }
}

// ---------------------------------------------------------------------------
// Status (pay page polling) — lazy hold expiry + at most one Verify GET per 3 s
// ---------------------------------------------------------------------------
export type PaymentView = {
  orderId: number;
  orderStatus: string;
  paymentStatus: string | null;
  holdExpiresAt: string | null;
};

export async function refreshPaymentStatus(deps: Deps, orderId: number, opts: { force?: boolean } = {}): Promise<PaymentView | null> {
  const load = async () => {
    const [r] = await rows<{ status: string; hold_expires_at: Date | null; payment_status: string | null; invoice_id: string | null; last_checked_at: Date | null }>(
      deps.db,
      sql`
      SELECT o.status, o.hold_expires_at, p.status AS payment_status, p.invoice_id, p.last_checked_at
      FROM orders o LEFT JOIN LATERAL (SELECT * FROM payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) p ON true
      WHERE o.id = ${orderId}`,
    );
    return r;
  };
  let r = await load();
  if (!r) return null;
  if (r.payment_status === "open" && r.invoice_id) {
    const fresh = r.last_checked_at && Date.now() - new Date(r.last_checked_at).getTime() < 3_000;
    if (opts.force || !fresh) {
      try {
        await markPaid(deps, r.invoice_id, "poll", { timeoutMs: 4_000 });
      } catch {
        /* Verify unreachable: keep showing the last known state */
      }
    }
  }
  r = (await load())!;
  if (r.status === "pending" && r.hold_expires_at && new Date(r.hold_expires_at).getTime() < Date.now()) {
    await cancelPendingOrder(deps.db, orderId, "hold_expired", "system");
    r = (await load())!;
  }
  return {
    orderId,
    orderStatus: r.status,
    paymentStatus: r.payment_status,
    holdExpiresAt: r.hold_expires_at ? new Date(r.hold_expires_at).toISOString() : null,
  };
}

// ---------------------------------------------------------------------------
// Cron reconcile (every 5 min, plan §1.7)
// ---------------------------------------------------------------------------
export type ReconcileSummary = {
  holdsExpired: number;
  staleCreating: number;
  checked: number;
  paid: number;
  expired: number;
  errors: number;
  receipts?: { returned: number; issued: number; pending: number; failed: number };
};

export async function reconcile(deps: Deps, opts: { batch?: number } = {}): Promise<ReconcileSummary> {
  const { db } = deps;
  const s: ReconcileSummary = { holdsExpired: 0, staleCreating: 0, checked: 0, paid: 0, expired: 0, errors: 0 };

  // 1. Open invoices first, so a payment that just arrived wins over its expiring hold.
  const open = await rows<{ invoice_id: string; order_id: number }>(
    db,
    sql`SELECT invoice_id, order_id FROM payments WHERE status = 'open' AND invoice_id IS NOT NULL
        ORDER BY last_checked_at NULLS FIRST, id LIMIT ${opts.batch ?? 50}`,
  );
  for (const p of open) {
    s.checked++;
    try {
      const r = await markPaid(deps, p.invoice_id, "cron", { timeoutMs: 5_000 });
      if (r === "paid" || r === "late_paid") s.paid++;
      if (r === "expired") s.expired++;
    } catch (e) {
      s.errors++;
      await paymentEvent(db, { invoiceId: p.invoice_id, orderId: p.order_id, source: "cron", type: "check_failed", error: isVerifyError(e) ? e.toLog() : "internal" });
    }
  }

  // 2. Holds past their time → cancelled, stock back (the invoice is still watched for 24 h).
  const holds = await rows<{ id: number }>(db, sql`SELECT id FROM orders WHERE status = 'pending' AND hold_expires_at < now() ORDER BY id LIMIT 200`);
  for (const o of holds) if (await cancelPendingOrder(db, o.id, "hold_expired", "system")) s.holdsExpired++;

  // 3. A checkout that crashed between reserving and creating the invoice.
  const stale = await rows<{ id: number; order_id: number }>(
    db,
    sql`SELECT id, order_id FROM payments WHERE status = 'creating' AND created_at < now() - interval '10 minutes' LIMIT 100`,
  );
  for (const p of stale) {
    await db.transaction(async (tx) => {
      await tx.execute(sql`UPDATE payments SET status = 'create_failed', error = 'stale_creating', updated_at = now() WHERE id = ${p.id} AND status = 'creating'`);
      await cancelOrderTx(tx, p.order_id, "payment_create_failed", "system");
      await paymentEvent(tx, { orderId: p.order_id, source: "cron", type: "create_failed", error: "stale_creating" });
    });
    s.staleCreating++;
  }

  // 4. eBarimt: pending returns, retries, and paid orders whose customer never came back.
  try {
    s.receipts = await reconcileReceipts(deps);
  } catch {
    s.errors++;
  }

  // 5. Housekeeping.
  await db.execute(sql`DELETE FROM carts WHERE user_id IS NULL AND updated_at < now() - interval '30 days'`);
  await db.execute(sql`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`);
  return s;
}
