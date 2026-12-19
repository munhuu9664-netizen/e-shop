/**
 * Swap the old SVG placeholders for the demo photos in an already-seeded DB
 * (a fresh `db:seed` uses the photos directly).
 *
 *   npm run db:demo-photos
 *
 * Only rows that still point at a bundled `/placeholders/*.svg` are touched, so media
 * uploaded through the admin is never overwritten. Safe to run more than once.
 * Run `npm run build` (or restart dev) afterwards: catalog reads are cached.
 */
import { config } from "dotenv";
import { and, eq, inArray, like } from "drizzle-orm";
import { createDb } from "../src/db/client";
import * as s from "../src/db/schema";
import { SEED_CATEGORY_IMAGE, SEED_PRODUCTS, seedImages } from "./seed-data";

config({ path: ".env.local" });

const SVG = "/placeholders/%.svg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (.env.local).");
  const db = createDb(url);

  try {
    const stats = { products: 0, skipped: 0, categories: 0, orderItems: 0 };

    await db.transaction(async (tx) => {
      for (const p of SEED_PRODUCTS) {
        const images = seedImages(p.slug);
        if (!images.length) continue;
        const [prod] = await tx.select({ id: s.products.id, name: s.products.name }).from(s.products).where(eq(s.products.slug, p.slug));
        if (!prod) continue;

        const media = await tx.select({ url: s.productMedia.url }).from(s.productMedia).where(eq(s.productMedia.productId, prod.id));
        const onlyPlaceholders = media.every((m) => m.url.startsWith("/placeholders/") && m.url.endsWith(".svg"));
        if (!onlyPlaceholders) {
          stats.skipped++;
          continue;
        }

        await tx.delete(s.productMedia).where(eq(s.productMedia.productId, prod.id));
        await tx
          .insert(s.productMedia)
          .values(images.map((u, position) => ({ productId: prod.id, type: "image" as const, url: u, alt: prod.name, position })));
        stats.products++;

        const items = await tx
          .update(s.orderItems)
          .set({ imageUrl: images[0] })
          .where(and(eq(s.orderItems.productId, prod.id), like(s.orderItems.imageUrl, SVG)))
          .returning({ id: s.orderItems.id });
        stats.orderItems += items.length;
      }

      const cats = await tx
        .select({ id: s.categories.id, slug: s.categories.slug, imageUrl: s.categories.imageUrl })
        .from(s.categories)
        .where(inArray(s.categories.slug, Object.keys(SEED_CATEGORY_IMAGE)));
      for (const c of cats) {
        if (c.imageUrl && !(c.imageUrl.startsWith("/placeholders/") && c.imageUrl.endsWith(".svg"))) continue;
        await tx.update(s.categories).set({ imageUrl: SEED_CATEGORY_IMAGE[c.slug] }).where(eq(s.categories.id, c.id));
        stats.categories++;
      }
    });

    console.log("Demo photos applied:", stats);
  } finally {
    await db.$client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
