// Email outbox (phase 9). Takes the db and the transport as parameters (no "server-only",
// no next/*) so integration tests run the real queries against a fake transport.
//
// Flow: a state change inserts an outbox row in its own transaction (enqueue*) → the request
// schedules flushOutbox() after the response → the reconcile cron flushes whatever is still
// due (retries with backoff). The row's dedupe key doubles as Resend's Idempotency-Key, so a
// crash between "sent" and "marked sent" does not send twice (Resend keeps keys for 24 h).
import { createHash } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import type { ShippingAddress } from "@/db/schema";
import type { ShippingMethod } from "@/lib/constants";
import {
  adminAlertEmail,
  lowStockEmail,
  orderConfirmationEmail,
  orderDeliveredEmail,
  orderRefundedEmail,
  orderShippedEmail,
  type OrderEmailData,
  type RenderedEmail,
} from "@/lib/email/templates";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Exec = Db | Tx;
async function rows<T>(x: Exec, q: SQL): Promise<T[]> {
  return (await x.execute(q)).rows as T[];
}

export const ORDER_EMAIL_KINDS = ["order_confirmation", "order_shipped", "order_delivered", "order_refunded"] as const;
export type OrderEmailKind = (typeof ORDER_EMAIL_KINDS)[number];
export type EmailKind = OrderEmailKind | "low_stock" | "admin_alert";

export const EMAIL_KIND_LABEL: Record<EmailKind, string> = {
  order_confirmation: "Захиалгын баталгаажуулалт",
  order_shipped: "Хүргэлтэд гарсан",
  order_delivered: "Хүргэгдсэн",
  order_refunded: "Буцаалт",
  low_stock: "Нөөц багасав",
  admin_alert: "Анхааруулга",
};

export type EmailMessage = { to: string; subject: string; html: string; text: string; idempotencyKey: string };

/** retry: try again later · permanent: give up · duplicate: the provider already took this key. */
export class EmailSendError extends Error {
  constructor(
    message: string,
    readonly kind: "retry" | "permanent" | "duplicate",
  ) {
    super(message);
  }
}

export type EmailTransport = { send(message: EmailMessage): Promise<{ id: string | null }> };

export type EmailDeps = {
  db: Db;
  /** null = not configured (local development without RESEND_API_KEY): rows are skipped. */
  transport: EmailTransport | null;
  /** Owner address for low-stock and payment alerts (ADMIN_ALERT_EMAIL). */
  adminEmail: string | null;
  /** Public origin for links in emails. */
  siteUrl: string;
};

/** Seed and test addresses never receive mail (prompt §12): example.*, .test, .invalid, localhost. */
const BLOCKED = /@(?:[^@\s]+\.)?(?:example\.(?:com|net|org)|test|invalid|localhost|example)$/i;
export const isDeliverable = (email: string) => /^[^@\s]+@[^@\s]+$/.test(email) && !BLOCKED.test(email.trim());

export const MAX_ATTEMPTS = 5;

// ---------------------------------------------------------------------------
// Enqueue (call inside the transaction that makes the change)
// ---------------------------------------------------------------------------

/**
 * One email per (kind, order) by default; refunds pass their refund id, manual resends a
 * unique suffix. The recipient is the order's email at the time of the change.
 */
export async function enqueueOrderEmail(x: Exec, orderId: number, kind: OrderEmailKind, opts: { key?: string; payload?: Record<string, unknown> } = {}) {
  const key = opts.key ?? `${kind}:${orderId}`;
  const r = await rows<{ id: number }>(
    x,
    sql`INSERT INTO email_outbox (dedupe_key, kind, order_id, to_email, payload)
        SELECT ${key}, ${kind}, id, email, ${JSON.stringify(opts.payload ?? {})}::jsonb FROM orders WHERE id = ${orderId}
        ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
  );
  return r[0]?.id ?? null;
}

/**
 * Variants of a just-paid order that are at or under their threshold. At most one email per
 * variant per Ulaanbaatar day. Paid orders only: an abandoned checkout must not alert
 * (prompt §10: the old repo did).
 */
export async function enqueueLowStock(x: Exec, orderId: number) {
  await x.execute(sql`
    INSERT INTO email_outbox (dedupe_key, kind, payload)
    SELECT DISTINCT 'low_stock:' || v.id || ':' || to_char(now() AT TIME ZONE 'Asia/Ulaanbaatar', 'YYYY-MM-DD'), 'low_stock', jsonb_build_object('variantId', v.id)
    FROM order_items oi JOIN product_variants v ON v.id = oi.variant_id
    WHERE oi.order_id = ${orderId} AND v.stock <= v.low_stock_threshold
    ON CONFLICT (dedupe_key) DO NOTHING`);
}

/** Owner alert; the same message is sent at most once an hour. */
export async function enqueueAlert(x: Exec, message: string) {
  const hash = createHash("sha256").update(message).digest("hex").slice(0, 16);
  const hour = Math.floor(Date.now() / 3_600_000);
  await x.execute(sql`
    INSERT INTO email_outbox (dedupe_key, kind, payload)
    VALUES (${`admin_alert:${hash}:${hour}`}, 'admin_alert', ${JSON.stringify({ message: message.slice(0, 2000) })}::jsonb)
    ON CONFLICT (dedupe_key) DO NOTHING`);
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------
type OutboxRow = { id: number; dedupe_key: string; kind: EmailKind; order_id: number | null; to_email: string | null; payload: Record<string, unknown>; attempts: number };

async function orderData(db: Db, orderId: number, siteUrl: string): Promise<OrderEmailData | null> {
  const [o] = await rows<{
    id: number; shipping_address: ShippingAddress; subtotal_mnt: number; shipping_mnt: number; total_mnt: number; refunded_mnt: number;
    shipping_method: ShippingMethod; carrier: string | null; tracking_number: string | null;
  }>(db, sql`SELECT id, shipping_address, subtotal_mnt, shipping_mnt, total_mnt, refunded_mnt, shipping_method, carrier, tracking_number FROM orders WHERE id = ${orderId}`);
  if (!o) return null;
  const items = await rows<{ name: string; options: { color?: string | null; size?: string | null }; qty: number; unit_price_mnt: number }>(
    db,
    sql`SELECT name, options, qty, unit_price_mnt FROM order_items WHERE order_id = ${orderId} ORDER BY id`,
  );
  return {
    orderNo: `ORD-${o.id}`,
    customerName: o.shipping_address?.name ?? "",
    items: items.map((i) => ({ name: i.name, options: i.options ?? {}, qty: i.qty, unitPriceMnt: i.unit_price_mnt })),
    subtotalMnt: o.subtotal_mnt,
    shippingMnt: o.shipping_mnt,
    totalMnt: o.total_mnt,
    refundedMnt: o.refunded_mnt,
    address: o.shipping_address,
    shippingMethod: o.shipping_method,
    carrier: o.carrier,
    trackingNumber: o.tracking_number,
    orderUrl: `${siteUrl}/account/orders/${o.id}`,
    siteUrl,
  };
}

/** null = nothing to send any more (order gone, stock already refilled). */
async function render(deps: EmailDeps, row: OutboxRow): Promise<RenderedEmail | null> {
  const { db, siteUrl } = deps;
  switch (row.kind) {
    case "order_confirmation":
    case "order_shipped":
    case "order_delivered":
    case "order_refunded": {
      if (row.order_id === null) return null;
      const d = await orderData(db, row.order_id, siteUrl);
      if (!d) return null;
      if (row.kind === "order_confirmation") return orderConfirmationEmail(d);
      if (row.kind === "order_shipped") return orderShippedEmail(d);
      if (row.kind === "order_delivered") return orderDeliveredEmail(d);
      // Totals as of this refund (a later refund must not change what this email says).
      const refundedMnt = typeof row.payload.refundedMnt === "number" ? row.payload.refundedMnt : d.refundedMnt;
      return orderRefundedEmail({ ...d, refundedMnt }, { amountMnt: Number(row.payload.amountMnt ?? 0) });
    }
    case "low_stock": {
      const [v] = await rows<{ name: string; sku: string; color: string | null; size: string | null; stock: number; threshold: number }>(
        db,
        sql`SELECT p.name, v.sku, v.color, v.size, v.stock, v.low_stock_threshold AS threshold
            FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ${Number(row.payload.variantId)}`,
      );
      if (!v || v.stock > v.threshold) return null;
      return lowStockEmail([v], `${siteUrl}/admin/inventory?low=1`, siteUrl);
    }
    case "admin_alert":
      return adminAlertEmail(String(row.payload.message ?? ""), `${siteUrl}/admin`, siteUrl);
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Flush
// ---------------------------------------------------------------------------
export type FlushSummary = { sent: number; retry: number; failed: number; skipped: number };

async function finish(db: Db, row: OutboxRow, status: "sent" | "failed" | "skipped", fields: { error?: string | null; providerId?: string | null } = {}) {
  await db.execute(sql`
    UPDATE email_outbox SET status = ${status}::email_status, last_error = ${fields.error ?? null}, provider_id = ${fields.providerId ?? null},
      sent_at = ${status === "sent" ? sql`now()` : sql`NULL`}
    WHERE id = ${row.id}`);
  if (row.order_id === null || !(ORDER_EMAIL_KINDS as readonly string[]).includes(row.kind)) return;
  if (status === "sent") {
    // Activity log only after a real send (prompt §10: the old repo logged it without sending).
    await db.execute(sql`INSERT INTO order_events (order_id, type, note, actor) VALUES (${row.order_id}, 'email_sent', ${row.kind}, 'system')`);
    if (row.kind === "order_confirmation") {
      await db.execute(sql`UPDATE orders SET confirmation_email_sent_at = coalesce(confirmation_email_sent_at, now()) WHERE id = ${row.order_id}`);
    }
  } else if (status === "failed") {
    await db.execute(sql`INSERT INTO order_events (order_id, type, note, actor) VALUES (${row.order_id}, 'email_failed', ${`${row.kind}: ${fields.error ?? ""}`.slice(0, 300)}, 'system')`);
  }
}

/**
 * Sends due rows. Claiming pushes `next_attempt_at` forward (a lease with backoff), so two
 * flushers never pick the same row and a crash just means a later retry with the same key.
 */
export async function flushOutbox(deps: EmailDeps, opts: { batch?: number; ids?: number[] } = {}): Promise<FlushSummary> {
  const s: FlushSummary = { sent: 0, retry: 0, failed: 0, skipped: 0 };
  if (opts.ids && opts.ids.length === 0) return s;
  const only = opts.ids ? sql`AND id IN (${sql.join(opts.ids.map((i) => sql`${i}`), sql`, `)})` : sql``;
  const claimed = await rows<OutboxRow>(
    deps.db,
    sql`UPDATE email_outbox SET attempts = attempts + 1,
          next_attempt_at = now() + make_interval(mins => (CASE attempts WHEN 0 THEN 2 WHEN 1 THEN 10 WHEN 2 THEN 60 ELSE 360 END)::int)
        WHERE id IN (
          SELECT id FROM email_outbox WHERE status = 'pending' AND next_attempt_at <= now() ${only}
          ORDER BY id LIMIT ${opts.batch ?? 20} FOR UPDATE SKIP LOCKED)
        RETURNING id, dedupe_key, kind, order_id, to_email, payload, attempts`,
  );

  for (const row of claimed) {
    const to = row.to_email ?? deps.adminEmail;
    if (!to) {
      await finish(deps.db, row, "skipped", { error: "no_recipient" });
      s.skipped++;
      continue;
    }
    if (!isDeliverable(to)) {
      await finish(deps.db, row, "skipped", { error: "blocked_recipient" });
      s.skipped++;
      continue;
    }
    if (!deps.transport) {
      await finish(deps.db, row, "skipped", { error: "not_configured" });
      s.skipped++;
      continue;
    }
    let email: RenderedEmail | null;
    try {
      email = await render(deps, row);
    } catch (e) {
      console.error(`[email] render ${row.kind} #${row.id} failed`, e);
      email = null;
    }
    if (!email) {
      await finish(deps.db, row, "skipped", { error: "nothing_to_send" });
      s.skipped++;
      continue;
    }
    try {
      const r = await deps.transport.send({ to, subject: email.subject, html: email.html, text: email.text, idempotencyKey: row.dedupe_key });
      await finish(deps.db, row, "sent", { providerId: r.id });
      s.sent++;
    } catch (e) {
      const err = e instanceof EmailSendError ? e : new EmailSendError(e instanceof Error ? e.message : "send failed", "retry");
      const message = err.message.slice(0, 300);
      if (err.kind === "duplicate") {
        await finish(deps.db, row, "sent", { error: "duplicate_key" });
        s.sent++;
      } else if (err.kind === "permanent" || row.attempts >= MAX_ATTEMPTS) {
        console.error(`[email] ${row.kind} #${row.id} gave up: ${message}`);
        await finish(deps.db, row, "failed", { error: message });
        s.failed++;
      } else {
        await deps.db.execute(sql`UPDATE email_outbox SET last_error = ${message} WHERE id = ${row.id}`);
        s.retry++;
      }
    }
  }
  return s;
}

/** Admin "send again": a fresh row (new key), so it really goes out a second time. */
export async function resendOrderEmail(db: Db, orderId: number, kind: OrderEmailKind, actor: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const id = await enqueueOrderEmail(tx, orderId, kind, { key: `${kind}:${orderId}:manual:${Date.now()}` });
    if (id === null) return false;
    await tx.execute(sql`INSERT INTO order_events (order_id, type, note, actor) VALUES (${orderId}, 'email_requested', ${kind}, ${actor})`);
    return true;
  });
}
