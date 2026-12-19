/**
 * Deterministic seed (prompt §12, plan phase 1).
 *
 *   npm run db:seed                 # empty DB only
 *   npm run db:seed -- --reset      # truncate app tables (never neon_auth) and reseed
 *   npm run db:seed -- --catalog-only
 *
 * Same input → same rows: fixed PRNG seed, fixed anchor date, identities restarted on reset.
 * Orders are sample data (@example.com) and are never seeded when VERCEL_ENV=production.
 */
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { createDb } from "../src/db/client";
import * as s from "../src/db/schema";
import {
  CUSTOMER_NAMES,
  REVIEW_AUTHORS,
  REVIEW_TEXT,
  RURAL_PLACES,
  SEED_CATEGORIES,
  SEED_CATEGORY_IMAGE,
  SEED_PRODUCTS,
  UB_DISTRICTS,
  seedImages,
} from "./seed-data";

config({ path: ".env.local" });

const RNG_SEED = 20261218;
/** Fixed "now" for history. Bump deliberately to refresh dashboard windows. */
const ANCHOR = new Date(process.env.SEED_ANCHOR_DATE ?? "2026-12-18T00:00:00+08:00");
const ORDER_COUNT = 120;
const HISTORY_DAYS = 90;
const SYSTEM_ADMIN_ID = "00000000-0000-0000-0000-000000000000";

const APP_TABLES = [
  "mock_qpay_invoices",
  "mock_ebarimt_receipts",
  "rate_limits",
  "ebarimt_receipts",
  "refunds",
  "payment_events",
  "payments",
  "ai_usage",
  "reviews",
  "order_events",
  "order_items",
  "orders",
  "wishlist_items",
  "cart_items",
  "carts",
  "product_media",
  "product_variants",
  "products",
  "categories",
];

// ---------------------------------------------------------------------------
// Deterministic helpers
// ---------------------------------------------------------------------------
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(RNG_SEED);
const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
const daysBefore = (d: Date, days: number) => new Date(d.getTime() - days * 86_400_000);
const skuCode = (slug: string) =>
  slug
    .split("-")
    .map((w) => w[0])
    .join("")
    .toUpperCase();

// ---------------------------------------------------------------------------
async function main() {
  const args = new Set(process.argv.slice(2));
  const reset = args.has("--reset");
  const isProduction = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";
  const catalogOnly = args.has("--catalog-only") || isProduction;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (.env.local).");
  if (isProduction && reset) throw new Error("Refusing --reset in production.");

  const db = createDb(url);

  try {
    const [{ count: existing }] = await db.select({ count: sql<number>`count(*)::int` }).from(s.products);
    if (existing > 0 && !reset) {
      throw new Error("Database already has products. Re-run with --reset to wipe app tables and reseed.");
    }

    await db.transaction(async (tx) => {
      if (reset) {
        // App tables only — neon_auth is never touched.
        await tx.execute(sql.raw(`TRUNCATE ${APP_TABLES.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`));
      }

      // ---- Categories ------------------------------------------------------
      const cats = await tx
        .insert(s.categories)
        .values(
          SEED_CATEGORIES.map((c, i) => ({
            slug: c.slug,
            name: c.name,
            description: c.description,
            imageUrl: SEED_CATEGORY_IMAGE[c.slug] ?? `/placeholders/${c.slug}.svg`,
            position: i,
          })),
        )
        .returning({ id: s.categories.id, slug: s.categories.slug });
      const catId = new Map(cats.map((c) => [c.slug, c.id]));

      // ---- Products, variants, media, reviews --------------------------------
      type VariantRow = { id: number; productId: number; sku: string; color: string | null; size: string | null; priceMnt: number };
      const variantPool: (VariantRow & { name: string; imageUrl: string; ubOnly: boolean })[] = [];

      for (const [pi, p] of SEED_PRODUCTS.entries()) {
        const createdAt = daysBefore(ANCHOR, 120 - pi);
        const photos = seedImages(p.slug);
        const images = photos.length ? photos : [`/placeholders/${p.category}.svg`];
        const imageUrl = images[0];
        const [prod] = await tx
          .insert(s.products)
          .values({
            slug: p.slug,
            name: p.name,
            description: p.description,
            highlights: p.highlights,
            categoryId: catId.get(p.category)!,
            brand: "Maison",
            tags: p.tags,
            specs: p.specs,
            colors: p.colors,
            status: "active",
            deliveryZone: p.ulaanbaatarOnly ? "ulaanbaatar_only" : "all",
            position: pi,
            seoTitle: p.name,
            seoDescription: p.description.slice(0, 155),
            createdAt,
            updatedAt: createdAt,
          })
          .returning({ id: s.products.id });

        const code = skuCode(p.slug);
        const colorIndex = new Map(p.colors.map((c, i) => [c.name, i + 1]));
        const variants = await tx
          .insert(s.productVariants)
          .values(
            p.variants.map((v, vi) => ({
              productId: prod.id,
              sku: [code, v.color ? `C${colorIndex.get(v.color)}` : null, v.size].filter(Boolean).join("-"),
              color: v.color ?? null,
              size: v.size ?? null,
              priceMnt: v.priceMnt,
              compareAtMnt: v.compareAtMnt ?? null,
              stock: v.stock,
              position: vi,
            })),
          )
          .returning({
            id: s.productVariants.id,
            productId: s.productVariants.productId,
            sku: s.productVariants.sku,
            color: s.productVariants.color,
            size: s.productVariants.size,
            priceMnt: s.productVariants.priceMnt,
          });
        variantPool.push(...variants.map((v) => ({ ...v, name: p.name, imageUrl, ubOnly: !!p.ulaanbaatarOnly })));

        await tx
          .insert(s.productMedia)
          .values(images.map((url, position) => ({ productId: prod.id, type: "image" as const, url, alt: p.name, position })));

        // 3–6 sample reviews, skewed positive. Never in catalog-only (production) seeds: they are fabricated (E2).
        if (catalogOnly) continue;
        const reviewCount = int(3, 6);
        const authors = [...REVIEW_AUTHORS];
        const ratings: number[] = [];
        const reviewRows = Array.from({ length: reviewCount }, () => {
          const rating = pick([5, 5, 5, 4, 4, 3]);
          ratings.push(rating);
          const author = authors.splice(Math.floor(rng() * authors.length), 1)[0];
          const text = pick(REVIEW_TEXT[rating]);
          const at = addMinutes(daysBefore(ANCHOR, int(1, HISTORY_DAYS)), int(0, 1439));
          return {
            productId: prod.id,
            userId: null,
            authorName: author,
            rating,
            title: text.title,
            body: text.body,
            isSample: true,
            createdAt: at,
            updatedAt: at,
          };
        });
        await tx.insert(s.reviews).values(reviewRows);
        const avg = Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 100) / 100;
        await tx
          .update(s.products)
          .set({ ratingAvg: avg, ratingCount: ratings.length, updatedAt: createdAt })
          .where(sql`${s.products.id} = ${prod.id}`);
      }

      if (catalogOnly) return;

      // ---- Order history (~90 days) -------------------------------------------
      type Draft = {
        email: string;
        createdAt: Date;
        status: (typeof s.orderStatus.enumValues)[number];
        method: (typeof s.shippingMethod.enumValues)[number];
        items: { v: (typeof variantPool)[number]; qty: number }[];
        address: s.ShippingAddress;
        phone: string;
      };
      const drafts: Draft[] = [];
      for (let i = 0; i < ORDER_COUNT; i++) {
        const ageDays = rng() * HISTORY_DAYS;
        const createdAt = new Date(Math.round((ANCHOR.getTime() - ageDays * 86_400_000) / 60_000) * 60_000);
        const r = rng();
        const method = r < 0.15 ? "rural" : r < 0.3 ? "express" : "standard";
        const pool = method === "rural" ? variantPool.filter((v) => !v.ubOnly) : variantPool;
        const n = int(1, 3);
        const chosen = new Map<number, { v: (typeof variantPool)[number]; qty: number }>();
        while (chosen.size < n) {
          const v = pick(pool);
          if (!chosen.has(v.id)) chosen.set(v.id, { v, qty: rng() < 0.8 ? 1 : 2 });
        }
        const sr = rng();
        const status =
          ageDays > 14
            ? sr < 0.88 ? "delivered" : sr < 0.94 ? "refunded" : "cancelled"
            : ageDays > 7
              ? sr < 0.5 ? "shipped" : "delivered"
              : sr < 0.3 ? "paid" : sr < 0.65 ? "processing" : "shipped";
        const name = pick(CUSTOMER_NAMES);
        const phone = `${pick(["88", "99", "95", "80"])}${String(int(0, 999999)).padStart(6, "0")}`;
        const rural = pick(RURAL_PLACES);
        const address: s.ShippingAddress =
          method === "rural"
            ? { name, phone, province: rural.province, district: rural.district, khoroo: `${int(1, 9)}-р баг`, detail: `${int(1, 40)}-р байр, ${int(1, 60)} тоот` }
            : { name, phone, province: "Улаанбаатар", district: pick(UB_DISTRICTS), khoroo: `${int(1, 30)}-р хороо`, detail: `${int(1, 120)}-р байр, ${int(1, 200)} тоот` };
        drafts.push({ email: "", createdAt, status, method, items: [...chosen.values()], address, phone });
      }
      drafts.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      drafts.forEach((d, i) => (d.email = `seed-order-${String(i + 1).padStart(3, "0")}@example.com`));

      const totals = drafts.map((d) => {
        const subtotal = d.items.reduce((sum, it) => sum + it.v.priceMnt * it.qty, 0);
        const shipping = d.method === "standard" ? (subtotal >= 300_000 ? 0 : 5_000) : 15_000;
        const total = subtotal + shipping;
        return { subtotal, shipping, total, tax: Math.round(total / 11) };
      });

      // Timeline per order
      const timelines = drafts.map((d) => {
        const paidAt = d.status === "cancelled" ? null : addMinutes(d.createdAt, 2);
        const processingAt = addMinutes(d.createdAt, 60 * 6);
        const shippedAt = addMinutes(d.createdAt, 60 * 30);
        const deliveredAt = addMinutes(d.createdAt, 60 * (d.method === "rural" ? 24 * 5 : 54));
        const refundedAt = addMinutes(deliveredAt, 60 * 24 * 3);
        const cancelledAt = addMinutes(d.createdAt, 31);
        return { paidAt, processingAt, shippedAt, deliveredAt, refundedAt, cancelledAt };
      });

      const inserted = await tx
        .insert(s.orders)
        .values(
          drafts.map((d, i) => {
            const t = timelines[i];
            const shippedLike = ["shipped", "delivered", "refunded"].includes(d.status);
            const last =
              d.status === "cancelled" ? t.cancelledAt
              : d.status === "refunded" ? t.refundedAt
              : d.status === "delivered" ? t.deliveredAt
              : d.status === "shipped" ? t.shippedAt
              : d.status === "processing" ? t.processingAt
              : t.paidAt!;
            return {
              email: d.email,
              phone: d.phone,
              status: d.status,
              subtotalMnt: totals[i].subtotal,
              shippingMnt: totals[i].shipping,
              taxMnt: totals[i].tax,
              totalMnt: totals[i].total,
              refundedMnt: d.status === "refunded" ? totals[i].total : 0,
              shippingAddress: d.address,
              shippingMethod: d.method,
              carrier: shippedLike ? (d.method === "rural" ? "Хүргэлтийн компани" : "Өөрийн жолооч") : null,
              trackingNumber: shippedLike ? `SEED-TRK-${String(i + 1).padStart(4, "0")}` : null,
              holdExpiresAt: addMinutes(d.createdAt, 30),
              confirmationEmailSentAt: null, // sample orders: no email was ever sent
              paidAt: t.paidAt,
              cancelReason: d.status === "cancelled" ? "hold_expired" : null,
              createdAt: d.createdAt,
              updatedAt: last,
            };
          }),
        )
        .returning({ id: s.orders.id, email: s.orders.email });
      const orderId = new Map(inserted.map((o) => [o.email, o.id]));

      const items: (typeof s.orderItems.$inferInsert)[] = [];
      const events: (typeof s.orderEvents.$inferInsert)[] = [];
      const pays: (typeof s.payments.$inferInsert)[] = [];
      const payEvents: (typeof s.paymentEvents.$inferInsert)[] = [];
      const refundRows: (typeof s.refunds.$inferInsert)[] = [];
      const receipts: (typeof s.ebarimtReceipts.$inferInsert)[] = [];

      drafts.forEach((d, i) => {
        const id = orderId.get(d.email)!;
        const t = timelines[i];
        const invoiceId = `SEED-INV-${id}`;
        for (const it of d.items) {
          items.push({
            orderId: id,
            productId: it.v.productId,
            variantId: it.v.id,
            name: it.v.name,
            sku: it.v.sku,
            options: { color: it.v.color, size: it.v.size },
            imageUrl: it.v.imageUrl,
            unitPriceMnt: it.v.priceMnt,
            qty: it.qty,
            restockedQty: d.status === "refunded" ? it.qty : 0,
          });
        }
        const ev = (status: Draft["status"], at: Date, actor = "system", note?: string) =>
          events.push({ orderId: id, status, type: "status_changed", actor, note, createdAt: at });
        ev("pending", d.createdAt, "customer");
        if (d.status === "cancelled") {
          ev("cancelled", t.cancelledAt, "system", "Төлбөрийн хугацаа дууссан");
          pays.push({ orderId: id, invoiceId, idempotencyKey: `order-${id}-1`, amountMnt: totals[i].total, status: "expired", expiresAt: addMinutes(d.createdAt, 24 * 60), lastCheckedAt: addMinutes(d.createdAt, 24 * 60 + 5), createdAt: d.createdAt, updatedAt: addMinutes(d.createdAt, 24 * 60 + 5) });
          payEvents.push({ invoiceId, orderId: id, source: "cron", type: "expired", processedAt: addMinutes(d.createdAt, 24 * 60 + 5) });
          return;
        }
        ev("paid", t.paidAt!);
        // Sample receipt bookkeeping only (no lottery/QR columns exist — docs forbid storing them).
        receipts.push({
          orderId: id,
          idempotencyKey: `order-${id}-ebarimt-1`,
          requestBody: '{"sample":true}',
          ddtd: `SEED${String(id).padStart(29, "0")}`,
          status: d.status === "refunded" ? "returned" : "issued",
          amountMnt: totals[i].total,
          vat: Math.round((totals[i].total / 11) * 100) / 100,
          attempts: 1,
          issuedAt: addMinutes(t.paidAt!, 1),
          returnedAt: d.status === "refunded" ? t.refundedAt : null,
          createdAt: t.paidAt!,
          updatedAt: d.status === "refunded" ? t.refundedAt : addMinutes(t.paidAt!, 1),
        });
        pays.push({ orderId: id, invoiceId, idempotencyKey: `order-${id}-1`, amountMnt: totals[i].total, status: "paid", expiresAt: addMinutes(d.createdAt, 24 * 60), paidAt: t.paidAt, lastCheckedAt: t.paidAt, createdAt: d.createdAt, updatedAt: t.paidAt! });
        payEvents.push({ invoiceId, orderId: id, source: "callback", type: "paid", processedAt: t.paidAt! });
        if (d.status === "paid") return;
        ev("processing", t.processingAt, `admin:${SYSTEM_ADMIN_ID}`);
        if (d.status === "processing") return;
        ev("shipped", t.shippedAt, `admin:${SYSTEM_ADMIN_ID}`);
        if (d.status === "shipped") return;
        ev("delivered", t.deliveredAt, `admin:${SYSTEM_ADMIN_ID}`);
        if (d.status === "refunded") {
          ev("refunded", t.refundedAt, `admin:${SYSTEM_ADMIN_ID}`, "Буцаалт бүртгэв (жишээ)");
          refundRows.push({ orderId: id, amountMnt: totals[i].total, reason: "Хэрэглэгч буцаасан (жишээ)", bankReference: `SEED-REF-${id}`, createdBy: SYSTEM_ADMIN_ID, createdAt: t.refundedAt });
        }
      });

      await tx.insert(s.orderItems).values(items);
      await tx.insert(s.orderEvents).values(events);
      await tx.insert(s.payments).values(pays);
      await tx.insert(s.paymentEvents).values(payEvents);
      if (refundRows.length) await tx.insert(s.refunds).values(refundRows);
      if (receipts.length) await tx.insert(s.ebarimtReceipts).values(receipts);
    });

    const counts = await db.execute(sql`
      SELECT
        (SELECT count(*) FROM categories)::int AS categories,
        (SELECT count(*) FROM products)::int AS products,
        (SELECT count(*) FROM product_variants)::int AS variants,
        (SELECT count(*) FROM reviews)::int AS reviews,
        (SELECT count(*) FROM orders)::int AS orders,
        (SELECT count(*) FROM order_items)::int AS order_items,
        (SELECT count(*) FROM payments)::int AS payments,
        (SELECT count(*) FROM refunds)::int AS refunds,
        (SELECT coalesce(sum(total_mnt), 0)::bigint FROM orders WHERE status NOT IN ('cancelled','pending')) AS revenue_mnt
    `);
    console.log(`Seed complete${catalogOnly ? " (catalog only)" : ""}:`, counts.rows[0]);
  } finally {
    await db.$client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
