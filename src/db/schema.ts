/**
 * Drizzle schema (prompt §8 + implementation plan §2).
 * - Money: whole MNT in `integer` columns named *Mnt. Aggregate with ::bigint.
 * - Columns are camelCase in TS and snake_case in SQL (casing: "snake_case").
 * - neon_auth.* is owned by Neon Auth: read-only here, never migrated.
 *   FKs from user_id columns to neon_auth.user are added by a custom migration in phase 2.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// neon_auth.user lives in ./auth-schema.ts (kept out of drizzle-kit's schema file).

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export type ProductSpec = [label: string, value: string];
export type ProductColor = { name: string; hex: string; image?: string };
export type ShippingAddress = {
  name: string;
  phone: string;
  province: string; // аймаг / хот
  district: string; // дүүрэг / сум
  khoroo: string; // хороо / баг
  detail: string; // дэлгэрэнгүй хаяг
};
export type OrderItemOptions = { color?: string | null; size?: string | null };
export type QpayBankUrl = { name: string; logo: string; link: string };

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
export const productStatus = pgEnum("product_status", ["draft", "active", "archived"]);
export const deliveryZone = pgEnum("delivery_zone", ["all", "ulaanbaatar_only"]);
export const mediaType = pgEnum("media_type", ["image", "video"]);
export const orderStatus = pgEnum("order_status", [
  "pending",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
  "partially_refunded",
]);
export const shippingMethod = pgEnum("shipping_method", ["standard", "express", "rural"]);
export const ebarimtType = pgEnum("ebarimt_type", ["consumer", "business"]);
export const paymentStatus = pgEnum("payment_status", [
  "creating",
  "open",
  "paid",
  "expired",
  "create_failed",
  "amount_mismatch",
  "paid_needs_refund",
]);
export const paymentEventSource = pgEnum("payment_event_source", [
  "checkout",
  "callback",
  "poll",
  "cron",
  "admin",
]);
// pending → issued → return_pending → returned; failed = gave up (admin sees it, cron stops).
export const ebarimtStatus = pgEnum("ebarimt_status", ["pending", "issued", "failed", "returned", "return_pending"]);
// pending → sent; failed = gave up after retries or a permanent error; skipped = never sent on purpose.
export const emailStatus = pgEnum("email_status", ["pending", "sent", "failed", "skipped"]);

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------
export const categories = pgTable("categories", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  description: text().notNull().default(""),
  imageUrl: text(),
  position: integer().notNull().default(0),
});

export const products = pgTable(
  "products",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    slug: text().notNull().unique(),
    name: text().notNull(),
    description: text().notNull().default(""),
    highlights: text().array().notNull().default(sql`'{}'::text[]`),
    categoryId: integer()
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    brand: text().notNull().default(""),
    tags: text().array().notNull().default(sql`'{}'::text[]`),
    specs: jsonb().$type<ProductSpec[]>().notNull().default([]),
    colors: jsonb().$type<ProductColor[]>().notNull().default([]),
    status: productStatus().notNull().default("draft"),
    deliveryZone: deliveryZone().notNull().default("all"),
    position: integer().notNull().default(0),
    ratingAvg: numeric({ precision: 3, scale: 2, mode: "number" }).notNull().default(0),
    ratingCount: integer().notNull().default(0),
    seoTitle: text(),
    seoDescription: text(),
    // Mongolian text → 'simple' config (no stemming); trigram index on name covers fuzzy matches.
    searchTsv: tsvector().generatedAlwaysAs(
      sql`setweight(to_tsvector('simple', coalesce("name", '')), 'A') || setweight(to_tsvector('simple', coalesce("description", '')), 'B') || setweight(to_tsvector('simple', coalesce("brand", '')), 'C')`,
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("products_search_tsv_idx").using("gin", t.searchTsv),
    index("products_name_trgm_idx").using("gin", sql`${t.name} gin_trgm_ops`),
    index("products_category_status_idx").on(t.categoryId, t.status),
    check("products_rating_avg_range", sql`${t.ratingAvg} >= 0 AND ${t.ratingAvg} <= 5`),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    productId: integer()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: text().notNull().unique(),
    color: text(),
    size: text(),
    priceMnt: integer().notNull(),
    compareAtMnt: integer(),
    stock: integer().notNull().default(0),
    lowStockThreshold: integer().notNull().default(5),
    position: integer().notNull().default(0),
  },
  (t) => [
    unique("product_variants_option_uq").on(t.productId, t.color, t.size).nullsNotDistinct(),
    index("product_variants_product_idx").on(t.productId),
    check("product_variants_stock_nonneg", sql`${t.stock} >= 0`),
    check("product_variants_price_pos", sql`${t.priceMnt} > 0`),
    check("product_variants_compare_at", sql`${t.compareAtMnt} IS NULL OR ${t.compareAtMnt} > ${t.priceMnt}`),
  ],
);

export const productMedia = pgTable(
  "product_media",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    productId: integer()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    type: mediaType().notNull().default("image"),
    url: text().notNull(),
    alt: text().notNull().default(""),
    position: integer().notNull().default(0),
  },
  (t) => [index("product_media_product_idx").on(t.productId, t.position)],
);

// ---------------------------------------------------------------------------
// Cart & wishlist
// ---------------------------------------------------------------------------
export const carts = pgTable("carts", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().unique(), // null = guest cart (cookie)
  updatedAt: updatedAt(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid()
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: integer()
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    qty: integer().notNull(),
    addedAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.variantId] }),
    check("cart_items_qty_range", sql`${t.qty} > 0 AND ${t.qty} <= 99`),
  ],
);

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    userId: uuid().notNull(),
    productId: integer()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
export const orders = pgTable(
  "orders",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity({ startWith: 1001 }),
    userId: uuid(), // SET NULL on account deletion (FK added in phase 2)
    email: text().notNull(),
    phone: text().notNull(),
    status: orderStatus().notNull().default("pending"),
    subtotalMnt: integer().notNull(),
    shippingMnt: integer().notNull().default(0),
    taxMnt: integer().notNull().default(0), // informational: VAT included in total
    discountMnt: integer().notNull().default(0),
    totalMnt: integer().notNull(),
    refundedMnt: integer().notNull().default(0),
    currency: text().notNull().default("mnt"),
    shippingAddress: jsonb().$type<ShippingAddress>().notNull(),
    shippingMethod: shippingMethod().notNull().default("standard"),
    paymentMethod: text().notNull().default("qpay"),
    carrier: text(),
    trackingNumber: text(),
    cartHash: text(),
    holdExpiresAt: timestamp({ withTimezone: true }),
    ebarimtType: ebarimtType().notNull().default("consumer"),
    ebarimtRegNo: text(), // 7 digits, business receipts
    ebarimtConsumerNo: text(), // 8 digits, optional
    confirmationEmailSentAt: timestamp({ withTimezone: true }),
    paidAt: timestamp({ withTimezone: true }),
    cancelReason: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("orders_user_created_idx").on(t.userId, t.createdAt),
    index("orders_status_created_idx").on(t.status, t.createdAt),
    index("orders_pending_cart_hash_idx").on(t.userId, t.cartHash).where(sql`${t.status} = 'pending'`),
    check("orders_amounts_nonneg", sql`${t.subtotalMnt} >= 0 AND ${t.shippingMnt} >= 0 AND ${t.taxMnt} >= 0 AND ${t.discountMnt} >= 0 AND ${t.totalMnt} >= 0`),
    check("orders_refund_le_total", sql`${t.refundedMnt} >= 0 AND ${t.refundedMnt} <= ${t.totalMnt}`),
    check("orders_regno_format", sql`${t.ebarimtRegNo} IS NULL OR ${t.ebarimtRegNo} ~ '^[0-9]{7}$'`),
    check("orders_consumer_no_format", sql`${t.ebarimtConsumerNo} IS NULL OR ${t.ebarimtConsumerNo} ~ '^[0-9]{8}$'`),
  ],
);

/** Snapshot of what was bought: product edits never rewrite history. */
export const orderItems = pgTable(
  "order_items",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer().references(() => products.id, { onDelete: "set null" }),
    variantId: integer().references(() => productVariants.id, { onDelete: "set null" }),
    name: text().notNull(),
    sku: text().notNull(),
    options: jsonb().$type<OrderItemOptions>().notNull().default({}),
    imageUrl: text(),
    unitPriceMnt: integer().notNull(),
    qty: integer().notNull(),
    restockedQty: integer().notNull().default(0),
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    check("order_items_qty_pos", sql`${t.qty} > 0`),
    check("order_items_restock_range", sql`${t.restockedQty} >= 0 AND ${t.restockedQty} <= ${t.qty}`),
  ],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: orderStatus(), // set when the event is a status change
    type: text().notNull(), // e.g. status_changed, email_sent, refund_recorded, note
    note: text(),
    actor: text().notNull(), // system | customer | admin:<uuid>
    createdAt: createdAt(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.createdAt)],
);

/**
 * Transactional email outbox (phase 9). Rows are inserted in the same transaction as the
 * state change they announce, sent right after the response (`after()`), and retried by
 * the reconcile cron. `dedupeKey` is also Resend's Idempotency-Key.
 * `toEmail` null = the owner (ADMIN_ALERT_EMAIL, resolved when sending).
 */
export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    dedupeKey: text().notNull().unique(),
    kind: text().notNull(), // order_confirmation | order_shipped | order_delivered | order_refunded | low_stock | admin_alert
    orderId: integer().references(() => orders.id, { onDelete: "set null" }),
    toEmail: text(),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    status: emailStatus().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastError: text(),
    providerId: text(),
    sentAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("email_outbox_due_idx").on(t.nextAttemptAt).where(sql`${t.status} = 'pending'`),
    index("email_outbox_order_idx").on(t.orderId),
  ],
);

// ---------------------------------------------------------------------------
// Reviews & AI usage
// ---------------------------------------------------------------------------
export const reviews = pgTable(
  "reviews",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    productId: integer()
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    userId: uuid(), // cascade on account deletion (FK added in phase 2)
    authorName: text().notNull(),
    rating: smallint().notNull(),
    title: text().notNull().default(""),
    body: text().notNull().default(""),
    isSample: boolean().notNull().default(false), // seed/demo content, hidden in production (E2)
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("reviews_user_product_uq").on(t.userId, t.productId),
    index("reviews_product_idx").on(t.productId, t.createdAt),
    check("reviews_rating_range", sql`${t.rating} BETWEEN 1 AND 5`),
  ],
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    visitorId: text().notNull(),
    feature: text().notNull(),
    day: date({ mode: "string" }).notNull(),
    count: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.visitorId, t.feature, t.day] })],
);

// ---------------------------------------------------------------------------
// Payments (Verify.MN QPay), refunds, eBarimt
// ---------------------------------------------------------------------------
export const payments = pgTable(
  "payments",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer()
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    invoiceId: text().unique(), // null while status = creating
    idempotencyKey: text().notNull().unique(), // order-<id>-<attempt>
    amountMnt: integer().notNull(),
    status: paymentStatus().notNull().default("creating"),
    qrText: text(),
    qrImage: text(), // base64 PNG
    urls: jsonb().$type<QpayBankUrl[]>(),
    expiresAt: timestamp({ withTimezone: true }),
    paidAt: timestamp({ withTimezone: true }),
    lastCheckedAt: timestamp({ withTimezone: true }),
    error: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // One live payment per order.
    uniqueIndex("payments_one_live_per_order_uq")
      .on(t.orderId)
      .where(sql`${t.status} IN ('creating', 'open')`),
    index("payments_status_checked_idx").on(t.status, t.lastCheckedAt),
    check("payments_amount_range", sql`${t.amountMnt} BETWEEN 100 AND 100000000`),
  ],
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    invoiceId: text(),
    orderId: integer().references(() => orders.id, { onDelete: "set null" }),
    source: paymentEventSource().notNull(),
    type: text().notNull(), // e.g. paid, expired, signature_invalid, create_failed, amount_mismatch
    error: text(),
    processedAt: createdAt(),
  },
  (t) => [
    index("payment_events_invoice_idx").on(t.invoiceId),
    index("payment_events_errors_idx").on(t.processedAt).where(sql`${t.error} IS NOT NULL`),
  ],
);

/** Bookkeeping only: money is transferred manually by the admin via bank (C3, C4). */
export const refunds = pgTable(
  "refunds",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer()
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    amountMnt: integer().notNull(),
    reason: text().notNull(),
    method: text().notNull().default("bank_transfer"),
    bankReference: text().notNull().unique(),
    createdBy: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("refunds_order_idx").on(t.orderId),
    check("refunds_amount_pos", sql`${t.amountMnt} > 0`),
  ],
);

/**
 * One row per receipt attempt (key order-<id>-ebarimt-<n>). Docs (ebarimt-receipt.md):
 * the lottery number and QR content come once and must NOT be stored — they are shown to
 * the customer from the API response only, so there are no columns for them.
 */
export const ebarimtReceipts = pgTable(
  "ebarimt_receipts",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer()
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    idempotencyKey: text().notNull().unique(),
    requestBody: text().notNull(), // byte-identical retries with the same key
    ddtd: text().unique(),
    status: ebarimtStatus().notNull().default("pending"),
    amountMnt: integer().notNull(),
    vat: numeric({ precision: 14, scale: 2, mode: "number" }),
    business: boolean().notNull().default(false),
    attempts: integer().notNull().default(0),
    issuedAt: timestamp({ withTimezone: true }),
    returnedAt: timestamp({ withTimezone: true }),
    error: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("ebarimt_receipts_order_idx").on(t.orderId),
    index("ebarimt_receipts_status_idx").on(t.status),
    // At most one receipt per order is live (pending or issued) at a time.
    uniqueIndex("ebarimt_receipts_one_live_uq").on(t.orderId).where(sql`${t.status} IN ('pending', 'issued')`),
  ],
);

/** Fake eBarimt receipts for VERIFY_MN_MODE=mock only. */
export const mockEbarimtReceipts = pgTable("mock_ebarimt_receipts", {
  idempotencyKey: text().primaryKey(),
  requestBody: text().notNull(),
  ddtd: text().notNull().unique(),
  amount: numeric({ precision: 14, scale: 2, mode: "number" }).notNull(),
  vat: numeric({ precision: 14, scale: 2, mode: "number" }).notNull(),
  business: boolean().notNull().default(false),
  status: text().notNull().default("ISSUED"), // ISSUED | RETURNED
  createdAt: createdAt(),
});

/**
 * Fake QPay invoices for VERIFY_MN_MODE=mock only (dev, tests, preview demos).
 * The mock client refuses to run in production (env guard), so this stays empty there.
 */
export const mockQpayInvoices = pgTable("mock_qpay_invoices", {
  invoiceId: text().primaryKey(),
  idempotencyKey: text().notNull().unique(),
  requestBody: text().notNull(),
  amountMnt: integer().notNull(),
  description: text().notNull(),
  callbackUrl: text(),
  status: text().notNull().default("OPEN"), // OPEN | PAID | EXPIRED
  paidAt: timestamp({ withTimezone: true }),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Postgres-backed rate limiting (no Redis in the stack)
// ---------------------------------------------------------------------------
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text().notNull(),
    windowStart: timestamp({ withTimezone: true }).notNull(),
    count: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);
