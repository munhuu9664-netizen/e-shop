// Product save: one transaction for product + variants + media. Variants are updated in
// place by id (carts and order history keep their links); removed ones are deleted
// (cart lines cascade, order items keep their snapshot with variant_id = NULL).
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import type { ProductData } from "@/lib/product-form";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
async function rows<T>(x: Db | Tx, q: SQL): Promise<T[]> {
  return (await x.execute(q)).rows as T[];
}

export type SaveError = "not_found" | "slug_taken" | "sku_taken" | "option_duplicate" | "category_missing" | "variant_mismatch";
export type SaveResult = { ok: true; id: number } | { ok: false; error: SaveError; detail?: string };

class Abort extends Error {
  constructor(readonly code: SaveError, readonly detail?: string) {
    super(code);
  }
}

/** Postgres unique violation → which rule broke (driver errors may be wrapped in `cause`). */
function uniqueViolation(e: unknown): { constraint: string; detail: string } | null {
  for (let x: unknown = e, i = 0; x && i < 4; x = (x as { cause?: unknown }).cause, i++) {
    const err = x as { code?: string; constraint?: string; detail?: string };
    if (err.code === "23505") return { constraint: err.constraint ?? "", detail: err.detail ?? "" };
  }
  return null;
}

export async function saveProduct(db: Db, p: ProductData): Promise<SaveResult> {
  try {
    const id = await db.transaction(async (tx) => {
      const [cat] = await rows(tx, sql`SELECT id FROM categories WHERE id = ${p.categoryId}`);
      if (!cat) throw new Abort("category_missing");
      // drizzle expands a JS array into a parameter list, so arrays travel as JSON.
      const textArray = (a: string[]) => sql`ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(a)}::jsonb))`;
      const values = sql`
        ${p.name}, ${p.slug}, ${p.description}, ${textArray(p.highlights)}, ${p.categoryId}, ${p.brand}, ${textArray(p.tags)},
        ${JSON.stringify(p.specs)}::jsonb, ${JSON.stringify(p.colors)}::jsonb, ${p.status}::product_status,
        ${p.deliveryZone}::delivery_zone, ${p.seoTitle ?? null}, ${p.seoDescription ?? null}`;
      let productId: number;
      if (p.id) {
        const r = await rows<{ id: number }>(
          tx,
          sql`UPDATE products SET (name, slug, description, highlights, category_id, brand, tags, specs, colors, status, delivery_zone, seo_title, seo_description, updated_at)
              = (${values}, now()) WHERE id = ${p.id} RETURNING id`,
        );
        if (!r.length) throw new Abort("not_found");
        productId = p.id;
      } else {
        const [r] = await rows<{ id: number }>(
          tx,
          sql`INSERT INTO products (name, slug, description, highlights, category_id, brand, tags, specs, colors, status, delivery_zone, seo_title, seo_description)
              VALUES (${values}) RETURNING id`,
        );
        productId = r.id;
      }

      // Variants: ids must belong to this product.
      const existing = await rows<{ id: number }>(tx, sql`SELECT id FROM product_variants WHERE product_id = ${productId}`);
      const have = new Set(existing.map((v) => v.id));
      if (p.variants.some((v) => v.id && !have.has(v.id))) throw new Abort("variant_mismatch");
      const keep = new Set(p.variants.filter((v) => v.id).map((v) => v.id!));
      const gone = [...have].filter((i) => !keep.has(i));
      if (gone.length) await tx.execute(sql`DELETE FROM product_variants WHERE id IN (${sql.join(gone.map((g) => sql`${g}`), sql`, `)})`);
      // Free the unique (sku / color+size) slots first, so swaps between rows do not collide.
      if (keep.size) {
        await tx.execute(sql`
          UPDATE product_variants SET sku = '~tmp-' || id, color = '~tmp-' || id
          WHERE id IN (${sql.join([...keep].map((k) => sql`${k}`), sql`, `)})`);
      }
      for (const [position, v] of p.variants.entries()) {
        const cols = sql`${v.sku}, ${v.color ?? null}, ${v.size ?? null}, ${v.priceMnt}, ${v.compareAtMnt ?? null}, ${v.stock}, ${v.lowStockThreshold}, ${position}`;
        if (v.id) {
          await tx.execute(sql`
            UPDATE product_variants SET (sku, color, size, price_mnt, compare_at_mnt, stock, low_stock_threshold, position) = (${cols})
            WHERE id = ${v.id}`);
        } else {
          await tx.execute(sql`
            INSERT INTO product_variants (product_id, sku, color, size, price_mnt, compare_at_mnt, stock, low_stock_threshold, position)
            VALUES (${productId}, ${cols})`);
        }
      }

      await tx.execute(sql`DELETE FROM product_media WHERE product_id = ${productId}`);
      for (const [position, m] of p.media.entries()) {
        await tx.execute(sql`INSERT INTO product_media (product_id, type, url, alt, position) VALUES (${productId}, ${m.type}::media_type, ${m.url}, ${m.alt}, ${position})`);
      }
      return productId;
    });
    return { ok: true, id };
  } catch (e) {
    if (e instanceof Abort) return { ok: false, error: e.code, detail: e.detail };
    const u = uniqueViolation(e);
    if (u) {
      if (u.constraint.includes("slug")) return { ok: false, error: "slug_taken" };
      if (u.constraint.includes("sku")) return { ok: false, error: "sku_taken", detail: /=\((.*)\)/.exec(u.detail)?.[1] };
      if (u.constraint.includes("option")) return { ok: false, error: "option_duplicate" };
    }
    throw e;
  }
}

/** Archive = hidden from the shop, kept for order history (no hard delete). */
export async function setProductStatus(db: Db, id: number, status: "draft" | "active" | "archived"): Promise<boolean> {
  const r = await rows(db, sql`UPDATE products SET status = ${status}::product_status, updated_at = now() WHERE id = ${id} RETURNING id`);
  return r.length > 0;
}
