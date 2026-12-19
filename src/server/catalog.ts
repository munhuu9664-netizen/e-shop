import "server-only";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db, schema } from "@/db";
import type {
  CatalogCategory,
  CatalogMedia,
  CatalogProduct,
  CatalogVariant,
  ReviewSummary,
  SearchEntry,
} from "@/lib/catalog-types";
import { normalize } from "@/lib/catalog";
import { SHOW_SAMPLE_CONTENT } from "@/lib/flags";

export const PRODUCTS_TAG = "products";
export const REVIEWS_TAG = "reviews";

/** Every active product with category, variants and media. < 500 products, so one cached read. */
export async function getActiveCatalog(): Promise<CatalogProduct[]> {
  "use cache";
  cacheTag(PRODUCTS_TAG);
  cacheLife("hours");

  const { products: p, categories: c, productVariants: v, productMedia: m } = schema;
  const rows = await db()
    .select({
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.description,
      highlights: p.highlights,
      brand: p.brand,
      tags: p.tags,
      specs: p.specs,
      colors: p.colors,
      categoryId: p.categoryId,
      categorySlug: c.slug,
      categoryName: c.name,
      deliveryZone: p.deliveryZone,
      position: p.position,
      ratingAvg: p.ratingAvg,
      ratingCount: p.ratingCount,
      createdAt: p.createdAt,
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
    })
    .from(p)
    .innerJoin(c, eq(c.id, p.categoryId))
    .where(eq(p.status, "active"))
    .orderBy(asc(p.position), asc(p.id));
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const [variants, media] = await Promise.all([
    db().select().from(v).where(inArray(v.productId, ids)).orderBy(asc(v.position), asc(v.id)),
    db().select().from(m).where(inArray(m.productId, ids)).orderBy(asc(m.position), asc(m.id)),
  ]);

  const variantsBy = new Map<number, CatalogVariant[]>();
  for (const x of variants) {
    const list = variantsBy.get(x.productId) ?? [];
    list.push({
      id: x.id,
      sku: x.sku,
      color: x.color,
      size: x.size,
      priceMnt: x.priceMnt,
      compareAtMnt: x.compareAtMnt,
      stock: x.stock,
      lowStockThreshold: x.lowStockThreshold,
    });
    variantsBy.set(x.productId, list);
  }
  const mediaBy = new Map<number, CatalogMedia[]>();
  for (const x of media) {
    const list = mediaBy.get(x.productId) ?? [];
    list.push({ type: x.type, url: x.url, alt: x.alt });
    mediaBy.set(x.productId, list);
  }

  return rows
    .map((r): CatalogProduct | null => {
      const vs = variantsBy.get(r.id) ?? [];
      if (vs.length === 0) return null; // not purchasable → not listed
      const cheapest = vs.reduce((a, b) => (b.priceMnt < a.priceMnt ? b : a));
      const ms = mediaBy.get(r.id) ?? [];
      return {
        ...r,
        createdAt: r.createdAt.toISOString(),
        specs: r.specs as [string, string][],
        images: ms.filter((x) => x.type === "image"),
        video: ms.find((x) => x.type === "video") ?? null,
        variants: vs,
        minPriceMnt: cheapest.priceMnt,
        maxPriceMnt: Math.max(...vs.map((x) => x.priceMnt)),
        compareAtMnt: cheapest.compareAtMnt,
        inStock: vs.some((x) => x.stock > 0),
        sizes: [...new Set(vs.map((x) => x.size).filter((s): s is string => !!s))],
      };
    })
    .filter((x): x is CatalogProduct => x !== null);
}

export async function getProductBySlug(slug: string): Promise<CatalogProduct | null> {
  const all = await getActiveCatalog();
  return all.find((x) => x.slug === slug) ?? null;
}

export async function getCategories(): Promise<CatalogCategory[]> {
  "use cache";
  cacheTag(PRODUCTS_TAG);
  cacheLife("hours");
  const { categories: c, products: p } = schema;
  const rows = await db()
    .select({
      id: c.id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      imageUrl: c.imageUrl,
      position: c.position,
      productCount: count(p.id),
    })
    .from(c)
    .leftJoin(p, and(eq(p.categoryId, c.id), eq(p.status, "active")))
    .groupBy(c.id)
    .orderBy(asc(c.position));
  return rows;
}

/** Similar products: same category first, then best rated, excluding the product itself. */
export async function getSimilarProducts(product: CatalogProduct, limit = 4): Promise<CatalogProduct[]> {
  const all = await getActiveCatalog();
  const others = all.filter((x) => x.id !== product.id);
  const same = others.filter((x) => x.categoryId === product.categoryId);
  const rest = others.filter((x) => x.categoryId !== product.categoryId).sort((a, b) => b.ratingAvg - a.ratingAvg);
  return [...same, ...rest].slice(0, limit);
}

/** Compact index for the header's instant search (sent to the client). */
export async function getSearchIndex(): Promise<SearchEntry[]> {
  const all = await getActiveCatalog();
  return all.map((x) => ({
    slug: x.slug,
    name: x.name,
    categoryName: x.categoryName,
    categorySlug: x.categorySlug,
    priceMnt: x.minPriceMnt,
    image: x.images[0]?.url ?? null,
    terms: normalize([x.name, x.categoryName, x.brand, ...x.tags, ...x.colors.map((c) => c.name)].join(" ")),
  }));
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (ch) => `\\${ch}`);

/**
 * Full-text search for /products?q=… Returns ranked product ids.
 * Mongolian text: 'simple' config with prefix matching (no stemmer), plus trigram similarity on
 * the name and plain matches on category, colour and tags.
 */
export async function searchProductIds(rawQuery: string): Promise<number[]> {
  "use cache";
  cacheTag(PRODUCTS_TAG);
  cacheLife("hours");

  const q = normalize(rawQuery).slice(0, 100);
  const tokens = (q.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 5);
  if (tokens.length === 0) return [];
  const tsquery = tokens.map((t) => `${t}:*`).join(" & ");
  const like = `%${escapeLike(q)}%`;

  const { products: p, categories: c } = schema;
  const rows = await db()
    .select({ id: p.id })
    .from(p)
    .innerJoin(c, eq(c.id, p.categoryId))
    .where(
      and(
        eq(p.status, "active"),
        sql`(
          ${p.searchTsv} @@ to_tsquery('simple', ${tsquery})
          OR ${p.name} % ${q}
          OR ${c.name} ILIKE ${like}
          OR EXISTS (SELECT 1 FROM jsonb_array_elements(${p.colors}) col WHERE col->>'name' ILIKE ${like})
          OR EXISTS (SELECT 1 FROM unnest(${p.tags}) tag WHERE tag ILIKE ${like})
        )`,
      ),
    )
    .orderBy(
      desc(sql`ts_rank(${p.searchTsv}, to_tsquery('simple', ${tsquery})) + similarity(${p.name}, ${q})`),
      asc(p.position),
    )
    .limit(200);
  return rows.map((r) => r.id);
}

export async function getProductReviews(productId: number): Promise<ReviewSummary> {
  "use cache";
  cacheTag(REVIEWS_TAG, `${REVIEWS_TAG}:${productId}`);
  cacheLife("hours");
  const r = schema.reviews;
  const rows = await db()
    .select()
    .from(r)
    .where(and(eq(r.productId, productId), SHOW_SAMPLE_CONTENT ? undefined : eq(r.isSample, false)))
    .orderBy(desc(r.createdAt));
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as ReviewSummary["distribution"];
  for (const x of rows) distribution[x.rating as 1 | 2 | 3 | 4 | 5]++;
  const total = rows.reduce((a, x) => a + x.rating, 0);
  return {
    average: rows.length ? Math.round((total / rows.length) * 10) / 10 : 0,
    count: rows.length,
    distribution,
    items: rows.slice(0, 20).map((x) => ({
      id: x.id,
      authorName: x.authorName,
      rating: x.rating,
      title: x.title,
      body: x.body,
      createdAt: x.createdAt.toISOString(),
      isSample: x.isSample,
    })),
  };
}
