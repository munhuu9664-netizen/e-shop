/**
 * Prints an md5 checksum per app table (row content, ordered) plus a combined hash.
 * Used to prove the seed is deterministic: run seed --reset twice, compare output.
 */
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { createDb } from "../src/db/client";

config({ path: ".env.local" });

const TABLES = [
  "categories",
  "products",
  "product_variants",
  "product_media",
  "reviews",
  "orders",
  "order_items",
  "order_events",
  "payments",
  "payment_events",
  "refunds",
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (.env.local).");
  const db = createDb(url);
  try {
    const parts: string[] = [];
    for (const t of TABLES) {
      const res = await db.execute(
        sql.raw(`SELECT count(*)::int AS n, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h FROM "${t}" x`),
      );
      const row = res.rows[0] as { n: number; h: string };
      parts.push(`${t}:${row.n}:${row.h}`);
      console.log(`${t.padEnd(18)} ${String(row.n).padStart(5)}  ${row.h}`);
    }
    const all = await db.execute(sql`SELECT md5(${parts.join("\n")}) AS h`);
    console.log(`ALL                       ${(all.rows[0] as { h: string }).h}`);
  } finally {
    await db.$client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
