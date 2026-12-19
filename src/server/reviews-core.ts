// Reviews and account deletion (plan phase 7). Db injected so integration tests use it directly.
//
// Rules:
//   - Only products the user received may be reviewed: an order of theirs in `delivered` or
//     `partially_refunded` (partial refunds after delivery keep the goods with the customer;
//     admin-core only sets partially_refunded on delivered orders).
//   - One review per user and product (UNIQUE user_id, product_id); writing again updates it.
//   - The public name is «Батаа Б.»: first word + initial of the second; never the email.
//   - products.rating_avg / rating_count are recomputed from the reviews in the same
//     transaction. Sample (seed) reviews count only where they are shown (E2).
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Exec = Db | Tx;
async function rows<T>(x: Exec, q: SQL): Promise<T[]> {
  return (await x.execute(q)).rows as T[];
}

export const REVIEWABLE_STATUSES = ["delivered", "partially_refunded"] as const;
export const REVIEW_TITLE_MAX = 120;
export const REVIEW_BODY_MAX = 2000;

/** «Батаа Болд» → «Батаа Б.», «Батаа» → «Батаа», "" → «Худалдан авагч». */
export function reviewDisplayName(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Худалдан авагч";
  const first = words[0].slice(0, 40);
  if (words.length === 1) return first;
  return `${first} ${words[1].charAt(0).toLocaleUpperCase("mn-MN")}.`;
}

const reviewableSql = sql.raw(REVIEWABLE_STATUSES.map((s) => `'${s}'`).join(", "));

/** Product ids among `productIds` that the user has received. */
export async function reviewableProducts(db: Exec, userId: string, productIds?: number[]): Promise<Set<number>> {
  const filter = productIds?.length ? sql`AND oi.product_id IN (${sql.join(productIds.map((id) => sql`${id}`), sql`, `)})` : sql``;
  const r = await rows<{ product_id: number }>(
    db,
    sql`SELECT DISTINCT oi.product_id FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.user_id = ${userId} AND o.status IN (${reviewableSql}) AND oi.product_id IS NOT NULL ${filter}`,
  );
  return new Set(r.map((x) => x.product_id));
}

/** Recomputes the cached rating columns of the given products. */
export async function recomputeRatings(db: Exec, productIds: number[], includeSamples: boolean): Promise<void> {
  if (productIds.length === 0) return;
  const ids = sql.join(productIds.map((id) => sql`${id}`), sql`, `);
  await db.execute(sql`
    UPDATE products p SET
      rating_avg = coalesce(s.avg, 0),
      rating_count = coalesce(s.n, 0),
      updated_at = now()
    FROM (SELECT x.id, round(avg(r.rating)::numeric, 2) AS avg, count(r.id)::int AS n
          FROM products x LEFT JOIN reviews r ON r.product_id = x.id AND (${includeSamples}::boolean OR NOT r.is_sample)
          WHERE x.id IN (${ids}) GROUP BY x.id) s
    WHERE p.id = s.id`);
}

export type ReviewInput = { userId: string; userName: string; productId: number; rating: number; title: string; body: string };
export type ReviewError = "not_delivered" | "invalid_rating" | "too_long";
export type ReviewResult = { ok: true; created: boolean } | { ok: false; error: ReviewError };

export async function upsertReview(db: Db, input: ReviewInput, opts: { includeSamples: boolean }): Promise<ReviewResult> {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) return { ok: false, error: "invalid_rating" };
  const title = input.title.trim();
  const body = input.body.trim();
  if (title.length > REVIEW_TITLE_MAX || body.length > REVIEW_BODY_MAX) return { ok: false, error: "too_long" };

  return db.transaction(async (tx) => {
    // Eligibility is checked inside the transaction that writes, so a refund or a status
    // change cannot slip in between a check in the page and the insert.
    const ok = await reviewableProducts(tx, input.userId, [input.productId]);
    if (!ok.has(input.productId)) return { ok: false, error: "not_delivered" } as const;
    const [r] = await rows<{ created: boolean }>(
      tx,
      sql`INSERT INTO reviews (product_id, user_id, author_name, rating, title, body)
          VALUES (${input.productId}, ${input.userId}, ${reviewDisplayName(input.userName)}, ${input.rating}, ${title}, ${body})
          ON CONFLICT (user_id, product_id) DO UPDATE SET
            author_name = EXCLUDED.author_name, rating = EXCLUDED.rating, title = EXCLUDED.title,
            body = EXCLUDED.body, updated_at = now()
          RETURNING (xmax = 0) AS created`,
    );
    await recomputeRatings(tx, [input.productId], opts.includeSamples);
    return { ok: true, created: r.created } as const;
  });
}

/** The user's own reviews for these products (to pre-fill «Сэтгэгдэл засах»). */
export async function reviewsByUser(db: Exec, userId: string, productIds: number[]) {
  if (productIds.length === 0) return new Map<number, { rating: number; title: string; body: string }>();
  const r = await rows<{ product_id: number; rating: number; title: string; body: string }>(
    db,
    sql`SELECT product_id, rating, title, body FROM reviews
        WHERE user_id = ${userId} AND product_id IN (${sql.join(productIds.map((id) => sql`${id}`), sql`, `)})`,
  );
  return new Map(r.map((x) => [x.product_id, { rating: x.rating, title: x.title, body: x.body }]));
}

/**
 * Deletes the account row in neon_auth.user. FKs do the rest (migration 0002 + Neon Auth):
 * sessions, accounts, carts, wishlist and reviews cascade; orders keep their snapshot with
 * user_id = NULL (bookkeeping, eBarimt). Ratings of the products the user reviewed are
 * recomputed in the same transaction. Returns those product ids.
 */
export async function deleteUserAccount(db: Db, userId: string, opts: { includeSamples: boolean }): Promise<number[]> {
  return db.transaction(async (tx) => {
    const reviewed = await rows<{ product_id: number }>(tx, sql`SELECT product_id FROM reviews WHERE user_id = ${userId}`);
    await tx.execute(sql`DELETE FROM neon_auth."user" WHERE id = ${userId}`);
    const ids = reviewed.map((r) => r.product_id);
    await recomputeRatings(tx, ids, opts.includeSamples);
    return ids;
  });
}
