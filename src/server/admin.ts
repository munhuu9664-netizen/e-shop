import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { EBARIMT_FEE_MNT, QPAY_FEE_RATE, VERIFY_FEE_PER_PAID_INVOICE_MNT } from "@/lib/constants";

// Every caller is an admin page/action that ran requireAdmin() first.

async function q<T>(query: SQL): Promise<T[]> {
  return (await db().execute(query)).rows as T[];
}

/** Orders that count as sales: paid at some point and not merely cancelled. */
const SOLD = sql`status IN ('paid', 'processing', 'shipped', 'delivered', 'partially_refunded', 'refunded')`;

export type Kpi = { revenue: number; orders: number; aov: number; prevRevenue: number; prevOrders: number; prevAov: number };

export async function dashboardKpis(): Promise<Kpi> {
  const [r] = await q<{ rev: string; n: number; prev_rev: string; prev_n: number }>(sql`
    SELECT
      coalesce(sum(total_mnt - refunded_mnt) FILTER (WHERE paid_at >= now() - interval '30 days'), 0)::bigint AS rev,
      count(*) FILTER (WHERE paid_at >= now() - interval '30 days')::int AS n,
      coalesce(sum(total_mnt - refunded_mnt) FILTER (WHERE paid_at < now() - interval '30 days'), 0)::bigint AS prev_rev,
      count(*) FILTER (WHERE paid_at < now() - interval '30 days')::int AS prev_n
    FROM orders WHERE ${SOLD} AND paid_at >= now() - interval '60 days'`);
  const revenue = Number(r.rev);
  const prevRevenue = Number(r.prev_rev);
  return {
    revenue,
    orders: r.n,
    aov: r.n ? Math.round(revenue / r.n) : 0,
    prevRevenue,
    prevOrders: r.prev_n,
    prevAov: r.prev_n ? Math.round(prevRevenue / r.prev_n) : 0,
  };
}

/** Daily net revenue (Ulaanbaatar days), zero-filled. */
export async function revenueSeries(days: 30 | 90) {
  return q<{ day: string; revenue: number; orders: number }>(sql`
    WITH d AS (
      SELECT generate_series((now() AT TIME ZONE 'Asia/Ulaanbaatar')::date - (${days}::int - 1), (now() AT TIME ZONE 'Asia/Ulaanbaatar')::date, interval '1 day')::date AS day
    )
    SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
           coalesce(sum(o.total_mnt - o.refunded_mnt), 0)::int AS revenue,
           count(o.id)::int AS orders
    FROM d LEFT JOIN orders o ON (o.paid_at AT TIME ZONE 'Asia/Ulaanbaatar')::date = d.day AND o.status IN ('paid', 'processing', 'shipped', 'delivered', 'partially_refunded', 'refunded')
    GROUP BY d.day ORDER BY d.day`);
}

export async function topProducts(limit = 5) {
  return q<{ product_id: number | null; name: string; qty: number; revenue: number }>(sql`
    SELECT oi.product_id, max(oi.name) AS name, sum(oi.qty)::int AS qty, sum(oi.qty * oi.unit_price_mnt)::int AS revenue
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.status IN ('paid', 'processing', 'shipped', 'delivered', 'partially_refunded') AND o.paid_at >= now() - interval '30 days'
    GROUP BY oi.product_id ORDER BY revenue DESC LIMIT ${limit}`);
}

export async function lowStock(limit = 8) {
  return q<{ id: number; product_id: number; name: string; sku: string; color: string | null; size: string | null; stock: number; threshold: number }>(sql`
    SELECT v.id, p.id AS product_id, p.name, v.sku, v.color, v.size, v.stock, v.low_stock_threshold AS threshold
    FROM product_variants v JOIN products p ON p.id = v.product_id
    WHERE p.status = 'active' AND v.stock <= v.low_stock_threshold
    ORDER BY v.stock, p.name LIMIT ${limit}`);
}

export async function recentOrders(limit = 6) {
  return q<{ id: number; email: string; name: string; status: string; total_mnt: number; created_at: Date }>(sql`
    SELECT id, email, shipping_address->>'name' AS name, status, total_mnt, created_at
    FROM orders ORDER BY created_at DESC LIMIT ${limit}`);
}

export type PaymentIssue = { kind: string; orderId: number | null; detail: string; at: Date };

/**
 * Everything that needs a human: money in the wrong place, receipts that did not go
 * through, Verify.MN problems (R3: there is no balance API, so failures are the signal).
 */
export async function paymentIssues(): Promise<PaymentIssue[]> {
  const rows = await q<{ kind: string; order_id: number | null; detail: string | null; at: Date }>(sql`
    (SELECT p.status::text AS kind, p.order_id, p.error AS detail, p.updated_at AS at
       FROM payments p JOIN orders o ON o.id = p.order_id
      WHERE p.status IN ('paid_needs_refund', 'amount_mismatch') AND o.refunded_mnt < p.amount_mnt)
    UNION ALL
    (SELECT 'create_failed', order_id, error, updated_at FROM payments
      WHERE status = 'create_failed' AND updated_at > now() - interval '7 days' AND error IS DISTINCT FROM 'stale_creating')
    UNION ALL
    (SELECT 'ebarimt_' || status::text, order_id, error, updated_at FROM ebarimt_receipts
      WHERE status = 'failed' AND error IS DISTINCT FROM 'reissued_lost_response'
         OR (status IN ('pending', 'return_pending') AND created_at < now() - interval '1 hour'))
    UNION ALL
    (SELECT 'ebarimt_missing', o.id, NULL, o.paid_at FROM orders o
      WHERE o.status IN ('paid', 'processing', 'shipped', 'delivered', 'partially_refunded') AND o.total_mnt > o.refunded_mnt
        AND o.paid_at < now() - interval '1 hour'
        AND NOT EXISTS (SELECT 1 FROM ebarimt_receipts r WHERE r.order_id = o.id AND r.status IN ('issued', 'pending', 'failed', 'return_pending')))
    UNION ALL
    (SELECT 'event_' || type, order_id, error, max(processed_at) FROM payment_events
      WHERE error IS NOT NULL AND processed_at > now() - interval '24 hours'
        AND type IN ('signature_invalid', 'confirm_failed', 'check_failed')
      GROUP BY type, order_id, error)
    ORDER BY at DESC LIMIT 30`);
  return rows.map((r) => ({ kind: r.kind, orderId: r.order_id, detail: r.detail ?? "", at: r.at }));
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
export const ORDER_TABS = ["all", "pending", "paid", "processing", "shipped", "delivered", "refunds", "cancelled"] as const;
export type OrderTab = (typeof ORDER_TABS)[number];
export const ORDERS_PAGE_SIZE = 20;

export async function listOrders(opts: { tab: OrderTab; query: string; page: number }) {
  const where: SQL[] = [];
  if (opts.tab === "refunds") where.push(sql`(o.refunded_mnt > 0 OR o.status IN ('refunded', 'partially_refunded'))`);
  else if (opts.tab !== "all") where.push(sql`o.status = ${opts.tab}::order_status`);
  const term = opts.query.trim();
  if (term) {
    const m = /^(?:ORD-)?(\d{1,9})$/i.exec(term);
    const like = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(
      m
        ? sql`(o.id = ${Number(m[1])} OR o.phone LIKE ${like})`
        : sql`(o.email ILIKE ${like} OR o.shipping_address->>'name' ILIKE ${like} OR o.phone LIKE ${like})`,
    );
  }
  const cond = where.length ? sql`WHERE ${sql.join(where, sql` AND `)}` : sql``;
  const [{ n }] = await q<{ n: number }>(sql`SELECT count(*)::int AS n FROM orders o ${cond}`);
  const list = await q<{ id: number; email: string; name: string; phone: string; status: string; total_mnt: number; refunded_mnt: number; items: number; created_at: Date; payment_status: string | null }>(sql`
    SELECT o.id, o.email, o.shipping_address->>'name' AS name, o.phone, o.status, o.total_mnt, o.refunded_mnt, o.created_at,
           (SELECT sum(qty)::int FROM order_items WHERE order_id = o.id) AS items,
           (SELECT status::text FROM payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS payment_status
    FROM orders o ${cond}
    ORDER BY o.created_at DESC
    LIMIT ${ORDERS_PAGE_SIZE} OFFSET ${(opts.page - 1) * ORDERS_PAGE_SIZE}`);
  return { total: n, list };
}

export async function orderCounts() {
  const rows = await q<{ status: string; n: number }>(sql`SELECT status::text, count(*)::int AS n FROM orders GROUP BY status`);
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
}

export async function adminOrder(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [o] = await q<{
    id: number; user_id: string | null; email: string; phone: string; status: string; subtotal_mnt: number; shipping_mnt: number; tax_mnt: number;
    total_mnt: number; refunded_mnt: number; shipping_address: { name: string; phone: string; province: string; district: string; khoroo: string; detail: string };
    shipping_method: string; carrier: string | null; tracking_number: string | null; ebarimt_type: string; ebarimt_reg_no: string | null;
    ebarimt_consumer_no: string | null; paid_at: Date | null; cancel_reason: string | null; hold_expires_at: Date | null; created_at: Date;
  }>(sql`SELECT * FROM orders WHERE id = ${id}`);
  if (!o) return null;
  const [items, events, payments, refunds, receipts] = await Promise.all([
    q<{ id: number; product_id: number | null; name: string; sku: string; options: { color?: string | null; size?: string | null }; image_url: string | null; unit_price_mnt: number; qty: number; restocked_qty: number }>(
      sql`SELECT id, product_id, name, sku, options, image_url, unit_price_mnt, qty, restocked_qty FROM order_items WHERE order_id = ${id} ORDER BY id`,
    ),
    q<{ id: number; status: string | null; type: string; note: string | null; actor: string; created_at: Date }>(
      sql`SELECT id, status, type, note, actor, created_at FROM order_events WHERE order_id = ${id} ORDER BY created_at, id`,
    ),
    q<{ id: number; invoice_id: string | null; status: string; amount_mnt: number; paid_at: Date | null; error: string | null; created_at: Date }>(
      sql`SELECT id, invoice_id, status, amount_mnt, paid_at, error, created_at FROM payments WHERE order_id = ${id} ORDER BY id`,
    ),
    q<{ id: number; amount_mnt: number; reason: string; bank_reference: string; created_by: string; created_at: Date; admin_email: string | null }>(sql`
      SELECT r.id, r.amount_mnt, r.reason, r.bank_reference, r.created_by, r.created_at, u.email AS admin_email
      FROM refunds r LEFT JOIN neon_auth."user" u ON u.id = r.created_by
      WHERE r.order_id = ${id} ORDER BY r.id`),
    q<{ id: number; ddtd: string | null; status: string; amount_mnt: number; business: boolean; error: string | null; issued_at: Date | null; returned_at: Date | null }>(
      sql`SELECT id, ddtd, status, amount_mnt, business, error, issued_at, returned_at FROM ebarimt_receipts WHERE order_id = ${id} ORDER BY id`,
    ),
  ]);
  const actorIds = [...new Set(events.map((e) => e.actor).filter((a) => a.startsWith("admin:")).map((a) => a.slice(6)))];
  const admins = actorIds.length
    ? await q<{ id: string; email: string }>(sql`SELECT id::text, email FROM neon_auth."user" WHERE id::text IN (${sql.join(actorIds.map((a) => sql`${a}`), sql`, `)})`)
    : [];
  const adminEmail = new Map(admins.map((a) => [a.id, a.email]));
  return { ...o, items, events: events.map((e) => ({ ...e, actorLabel: actorLabel(e.actor, adminEmail) })), payments, refunds, receipts };
}

/** Outbox rows of one order (admin order page: what really went out). */
export async function orderEmails(orderId: number) {
  return q<{ id: number; kind: string; status: string; to_email: string | null; attempts: number; last_error: string | null; sent_at: Date | null; created_at: Date }>(sql`
    SELECT id, kind, status::text, to_email, attempts, last_error, sent_at, created_at
    FROM email_outbox WHERE order_id = ${orderId} ORDER BY id`);
}

function actorLabel(actor: string, emails: Map<string, string>) {
  if (actor === "system") return "Систем";
  if (actor === "customer") return "Хэрэглэгч";
  if (actor.startsWith("admin:")) return emails.get(actor.slice(6)) ?? "Админ";
  return actor;
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
export async function listProductsAdmin(opts: { status: "all" | "active" | "draft" | "archived"; query: string }) {
  const where: SQL[] = [];
  if (opts.status !== "all") where.push(sql`p.status = ${opts.status}::product_status`);
  const term = opts.query.trim();
  if (term) {
    const like = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(sql`(p.name ILIKE ${like} OR p.slug ILIKE ${like} OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.sku ILIKE ${like}))`);
  }
  const cond = where.length ? sql`WHERE ${sql.join(where, sql` AND `)}` : sql``;
  return q<{ id: number; name: string; slug: string; status: string; category: string; variants: number; stock: number; min_price: number; max_price: number; image: string | null; updated_at: Date }>(sql`
    SELECT p.id, p.name, p.slug, p.status, c.name AS category, p.updated_at,
           (SELECT count(*)::int FROM product_variants v WHERE v.product_id = p.id) AS variants,
           (SELECT coalesce(sum(stock), 0)::int FROM product_variants v WHERE v.product_id = p.id) AS stock,
           (SELECT min(price_mnt) FROM product_variants v WHERE v.product_id = p.id) AS min_price,
           (SELECT max(price_mnt) FROM product_variants v WHERE v.product_id = p.id) AS max_price,
           (SELECT m.url FROM product_media m WHERE m.product_id = p.id AND m.type = 'image' ORDER BY m.position, m.id LIMIT 1) AS image
    FROM products p JOIN categories c ON c.id = p.category_id ${cond}
    ORDER BY p.status = 'archived', p.updated_at DESC`);
}

export async function categoriesForAdmin() {
  return q<{ id: number; name: string }>(sql`SELECT id, name FROM categories ORDER BY position, name`);
}

export async function productForEdit(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [p] = await q<{
    id: number; name: string; slug: string; description: string; highlights: string[]; category_id: number; brand: string; tags: string[];
    specs: [string, string][]; colors: { name: string; hex: string; image?: string }[]; status: "draft" | "active" | "archived";
    delivery_zone: "all" | "ulaanbaatar_only"; seo_title: string | null; seo_description: string | null;
  }>(sql`SELECT id, name, slug, description, highlights, category_id, brand, tags, specs, colors, status, delivery_zone, seo_title, seo_description FROM products WHERE id = ${id}`);
  if (!p) return null;
  const [variants, media] = await Promise.all([
    q<{ id: number; sku: string; color: string | null; size: string | null; price_mnt: number; compare_at_mnt: number | null; stock: number; low_stock_threshold: number }>(
      sql`SELECT id, sku, color, size, price_mnt, compare_at_mnt, stock, low_stock_threshold FROM product_variants WHERE product_id = ${id} ORDER BY position, id`,
    ),
    q<{ type: "image" | "video"; url: string; alt: string }>(sql`SELECT type, url, alt FROM product_media WHERE product_id = ${id} ORDER BY position, id`),
  ]);
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    highlights: p.highlights,
    categoryId: p.category_id,
    brand: p.brand,
    tags: p.tags,
    specs: p.specs,
    colors: p.colors,
    status: p.status,
    deliveryZone: p.delivery_zone,
    seoTitle: p.seo_title,
    seoDescription: p.seo_description,
    variants: variants.map((v) => ({ id: v.id, sku: v.sku, color: v.color, size: v.size, priceMnt: v.price_mnt, compareAtMnt: v.compare_at_mnt, stock: v.stock, lowStockThreshold: v.low_stock_threshold })),
    media,
  };
}

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------
export async function inventory(opts: { lowOnly: boolean; query: string }) {
  const where: SQL[] = [sql`p.status <> 'archived'`];
  if (opts.lowOnly) where.push(sql`v.stock <= v.low_stock_threshold`);
  const term = opts.query.trim();
  if (term) {
    const like = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(sql`(p.name ILIKE ${like} OR v.sku ILIKE ${like})`);
  }
  return q<{ id: number; product_id: number; name: string; status: string; sku: string; color: string | null; size: string | null; price_mnt: number; stock: number; threshold: number; image: string | null }>(sql`
    SELECT v.id, p.id AS product_id, p.name, p.status, v.sku, v.color, v.size, v.price_mnt, v.stock, v.low_stock_threshold AS threshold,
           (SELECT m.url FROM product_media m WHERE m.product_id = p.id AND m.type = 'image' ORDER BY m.position, m.id LIMIT 1) AS image
    FROM product_variants v JOIN products p ON p.id = v.product_id
    WHERE ${sql.join(where, sql` AND `)}
    ORDER BY p.name, v.position, v.id`);
}

// ---------------------------------------------------------------------------
// Finance (C5): one row per order paid in the range, fees per the 1 % plan
// ---------------------------------------------------------------------------
export type FinanceRow = {
  order: string;
  invoiceId: string;
  paidAt: Date;
  status: string;
  amount: number;
  qpayFee: number;
  toBank: number;
  verifyFee: number;
  refunded: number;
  net: number;
  ddtd: string;
  vat: number;
};

/** [from, to] are Ulaanbaatar calendar days (YYYY-MM-DD), inclusive. */
export async function financeRows(from: string, to: string): Promise<FinanceRow[]> {
  const rows = await q<{ id: number; invoice_id: string | null; paid_at: Date; status: string; amount: number; refunded: number; ddtd: string | null; vat: string | null; receipts: number }>(sql`
    SELECT o.id, p.invoice_id, p.paid_at, o.status, p.amount_mnt AS amount, o.refunded_mnt AS refunded,
           (SELECT r.ddtd FROM ebarimt_receipts r WHERE r.order_id = o.id AND r.status = 'issued' ORDER BY r.id DESC LIMIT 1) AS ddtd,
           (SELECT r.vat FROM ebarimt_receipts r WHERE r.order_id = o.id AND r.status = 'issued' ORDER BY r.id DESC LIMIT 1) AS vat,
           (SELECT count(*)::int FROM ebarimt_receipts r WHERE r.order_id = o.id AND r.ddtd IS NOT NULL) AS receipts
    FROM payments p JOIN orders o ON o.id = p.order_id
    WHERE p.status IN ('paid', 'paid_needs_refund')
      AND (p.paid_at AT TIME ZONE 'Asia/Ulaanbaatar')::date BETWEEN ${from}::date AND ${to}::date
    ORDER BY p.paid_at`);
  return rows.map((r) => {
    const qpayFee = Math.round(r.amount * QPAY_FEE_RATE * 100) / 100;
    const toBank = Math.round((r.amount - qpayFee) * 100) / 100;
    const returnedReceipts = Math.max(0, r.receipts - (r.ddtd ? 1 : 0));
    const verifyFee = VERIFY_FEE_PER_PAID_INVOICE_MNT + EBARIMT_FEE_MNT * (r.receipts + returnedReceipts);
    return {
      order: `ORD-${r.id}`,
      invoiceId: r.invoice_id ?? "",
      paidAt: r.paid_at,
      status: r.status,
      amount: r.amount,
      qpayFee,
      toBank,
      verifyFee,
      refunded: r.refunded,
      net: Math.round((toBank - r.refunded - verifyFee) * 100) / 100,
      ddtd: r.ddtd ?? "",
      vat: Number(r.vat ?? 0),
    };
  });
}
