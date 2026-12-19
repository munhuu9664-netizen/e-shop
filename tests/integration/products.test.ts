/**
 * Phase 6 product editor rules: one transaction, clear errors for duplicate slug / SKU /
 * option, variants updated in place (ids kept), SKU swaps between rows work.
 */
import { config } from "dotenv";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, schema } from "@/db/client";
import { productSchema, type ProductInput } from "@/lib/product-form";
import { saveProduct } from "@/server/products-core";

config({ path: ".env.local", quiet: true });
const RUN = `${Date.now()}`;

describe("product save (phase 6)", () => {
  const db = createDb(process.env.DATABASE_URL!);
  let categoryId: number;
  const made: number[] = [];

  const base = (over: Partial<ProductInput> = {}): ProductInput => ({
    name: "Тест ширээ",
    slug: `zz-prod-${RUN}`,
    description: "",
    highlights: ["Хус мод"],
    categoryId,
    brand: "",
    tags: [],
    specs: [["Материал", "Хус"]],
    colors: [],
    status: "draft",
    deliveryZone: "ulaanbaatar_only",
    seoTitle: "",
    seoDescription: "",
    variants: [
      { sku: `zz-${RUN}-a`, color: "Хар", size: "S", priceMnt: 100_000, compareAtMnt: null, stock: 3, lowStockThreshold: 1 },
      { sku: `zz-${RUN}-b`, color: "Хар", size: "M", priceMnt: 120_000, compareAtMnt: 150_000, stock: 2, lowStockThreshold: 1 },
    ],
    media: [{ type: "image", url: "/placeholders/living.svg", alt: "" }],
    ...over,
  });
  const save = async (input: ProductInput) => {
    const parsed = productSchema.parse(input);
    const r = await saveProduct(db, parsed);
    if (r.ok && !made.includes(r.id)) made.push(r.id);
    return r;
  };
  const variants = (productId: number) => db.select().from(schema.productVariants).where(eq(schema.productVariants.productId, productId)).orderBy(schema.productVariants.position);

  beforeAll(async () => {
    const [c] = await db.insert(schema.categories).values({ slug: `zz-test-prod-${RUN}`, name: "Тест" }).returning();
    categoryId = c.id;
  });
  afterAll(async () => {
    if (made.length) await db.delete(schema.products).where(inArray(schema.products.id, made));
    if (categoryId) await db.delete(schema.categories).where(eq(schema.categories.id, categoryId));
    await db.$client.end();
  });

  it("validates before touching the database", () => {
    const r = productSchema.safeParse(base({ variants: [{ sku: "a b", priceMnt: 50, stock: -1, lowStockThreshold: 0, compareAtMnt: 10 }] }));
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["variants.0.sku", "variants.0.priceMnt", "variants.0.stock"]));
    const dup = productSchema.safeParse(base({ variants: [base().variants[0], { ...base().variants[0], sku: `zz-${RUN}-c` }] }));
    expect(dup.error?.issues.some((i) => i.message.includes("давхардсан"))).toBe(true);
    expect(productSchema.safeParse(base({ status: "active", media: [] })).success).toBe(false);
  });

  it("creates, then edits in place (ids kept), swaps SKUs, removes a variant", async () => {
    const r = await save(base());
    if (!r.ok) throw new Error(r.error);
    const [a, b] = await variants(r.id);
    expect(a.sku).toBe(`ZZ-${RUN}-A`); // upper-cased
    // Swap SKUs between the two rows + change price: the unique index must not trip.
    const r2 = await save(
      base({
        id: r.id,
        variants: [
          { id: a.id, sku: b.sku, color: "Хар", size: "S", priceMnt: 99_000, compareAtMnt: null, stock: 3, lowStockThreshold: 1 },
          { id: b.id, sku: a.sku, color: "Хар", size: "M", priceMnt: 120_000, compareAtMnt: null, stock: 2, lowStockThreshold: 1 },
        ],
      }),
    );
    expect(r2).toEqual({ ok: true, id: r.id });
    const after = await variants(r.id);
    expect(after.map((v) => [v.id, v.sku, v.priceMnt])).toEqual([
      [a.id, b.sku, 99_000],
      [b.id, a.sku, 120_000],
    ]);
    // Remove one.
    await save(base({ id: r.id, variants: [{ id: a.id, sku: b.sku, color: "Хар", size: "S", priceMnt: 99_000, compareAtMnt: null, stock: 3, lowStockThreshold: 1 }] }));
    expect((await variants(r.id)).map((v) => v.id)).toEqual([a.id]);
  });

  it("duplicate slug / SKU from another product → clear errors, nothing half-saved", async () => {
    const first = await save(base({ slug: `zz-prod-${RUN}-x`, variants: [{ sku: `zz-${RUN}-x1`, priceMnt: 1000, stock: 1, lowStockThreshold: 0 }] }));
    if (!first.ok) throw new Error(first.error);
    const slugDup = await save(base({ slug: `zz-prod-${RUN}-x`, variants: [{ sku: `zz-${RUN}-y1`, priceMnt: 1000, stock: 1, lowStockThreshold: 0 }] }));
    expect(slugDup).toEqual({ ok: false, error: "slug_taken" });
    const skuDup = await save(base({ slug: `zz-prod-${RUN}-y`, variants: [{ sku: `zz-${RUN}-x1`, priceMnt: 1000, stock: 1, lowStockThreshold: 0 }] }));
    expect(skuDup).toMatchObject({ ok: false, error: "sku_taken" });
    // Rolled back: no product with that slug exists.
    expect(await db.select().from(schema.products).where(eq(schema.products.slug, `zz-prod-${RUN}-y`))).toHaveLength(0);
    // Variant ids from another product are refused.
    const [xv] = await variants(first.id);
    const other = await save(base({ slug: `zz-prod-${RUN}-z`, variants: [{ id: xv.id, sku: `zz-${RUN}-z1`, priceMnt: 1000, stock: 1, lowStockThreshold: 0 }] }));
    expect(other).toEqual({ ok: false, error: "variant_mismatch" });
  });
});
