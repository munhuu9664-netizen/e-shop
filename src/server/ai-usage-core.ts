// Daily free AI messages per visitor (prompt §12). Takes the db as a parameter (no
// "server-only") so the concurrency test runs the exact SQL against the test branch.
import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { STYLIST_DAILY_LIMIT } from "@/lib/stylist";

export type AiFeature = "stylist";

/** The calendar day is Ulaanbaatar's, so the allowance resets at local midnight. */
const TODAY = sql`(now() AT TIME ZONE 'Asia/Ulaanbaatar')::date`;

/**
 * Takes one message from today's allowance in a single statement. The row lock taken by
 * ON CONFLICT … DO UPDATE serialises concurrent requests, and the WHERE makes the update
 * a no-op once the limit is reached, so N parallel calls succeed at most `limit` times.
 * Returns the messages left after this one, or null when none were left.
 */
export async function consumeCredit(db: Db, visitorId: string, feature: AiFeature = "stylist", limit = STYLIST_DAILY_LIMIT): Promise<number | null> {
  const { rows } = await db.execute(sql`
    INSERT INTO ai_usage (visitor_id, feature, day, count)
    VALUES (${visitorId}, ${feature}, ${TODAY}, 1)
    ON CONFLICT (visitor_id, feature, day) DO UPDATE SET count = ai_usage.count + 1
    WHERE ai_usage.count < ${limit}
    RETURNING count`);
  const row = rows[0] as { count: number } | undefined;
  return row ? Math.max(0, limit - row.count) : null;
}

/** Gives a message back (the model failed before answering). Returns the messages left. */
export async function refundCredit(db: Db, visitorId: string, feature: AiFeature = "stylist", limit = STYLIST_DAILY_LIMIT): Promise<number> {
  const { rows } = await db.execute(sql`
    UPDATE ai_usage SET count = count - 1
    WHERE visitor_id = ${visitorId} AND feature = ${feature} AND day = ${TODAY} AND count > 0
    RETURNING count`);
  const row = rows[0] as { count: number } | undefined;
  return row ? Math.max(0, limit - row.count) : limit;
}

export async function creditsLeft(db: Db, visitorId: string, feature: AiFeature = "stylist", limit = STYLIST_DAILY_LIMIT): Promise<number> {
  const { rows } = await db.execute(sql`
    SELECT count FROM ai_usage WHERE visitor_id = ${visitorId} AND feature = ${feature} AND day = ${TODAY}`);
  const row = rows[0] as { count: number } | undefined;
  return Math.max(0, limit - (row?.count ?? 0));
}
