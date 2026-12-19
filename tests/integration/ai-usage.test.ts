/**
 * Phase 8 exit criterion (plan §3): 10 concurrent requests from one visitor → exactly 3 are
 * allowed. Runs the exact SQL the /api/chat route uses against the real database; needs only
 * DATABASE_URL (no OpenAI, no running app).
 */
import { config } from "dotenv";
import { like, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb, schema } from "@/db/client";
import { STYLIST_DAILY_LIMIT } from "@/lib/stylist";
import { consumeCredit, creditsLeft, refundCredit } from "@/server/ai-usage-core";

config({ path: ".env.local", quiet: true });

const URL_ = process.env.DATABASE_URL;
const d = URL_ ? describe : describe.skip;
const PREFIX = `test:ai-usage:${Date.now()}`;

d("AI allowance (ai_usage)", () => {
  const db = createDb(URL_!);

  afterAll(async () => {
    await db.delete(schema.aiUsage).where(like(schema.aiUsage.visitorId, `${PREFIX}%`));
    await db.$client.end();
  });

  it(`10 concurrent requests → exactly ${STYLIST_DAILY_LIMIT} allowed`, async () => {
    const visitor = `${PREFIX}:burst`;
    const results = await Promise.all(Array.from({ length: 10 }, () => consumeCredit(db, visitor)));
    const allowed = results.filter((r) => r !== null);
    expect(allowed).toHaveLength(STYLIST_DAILY_LIMIT);
    // Each allowed request saw a different remaining count: 2, 1, 0.
    expect([...allowed].sort()).toEqual([0, 1, 2]);
    const { rows } = await db.execute(sql`SELECT count FROM ai_usage WHERE visitor_id = ${visitor}`);
    expect(rows).toEqual([{ count: STYLIST_DAILY_LIMIT }]);
    expect(await creditsLeft(db, visitor)).toBe(0);
  });

  it("a refund (model failed) gives one message back, never below zero used", async () => {
    const visitor = `${PREFIX}:refund`;
    expect(await consumeCredit(db, visitor)).toBe(2);
    expect(await refundCredit(db, visitor)).toBe(3);
    expect(await refundCredit(db, visitor)).toBe(3); // nothing left to give back
    for (let i = 0; i < STYLIST_DAILY_LIMIT; i++) expect(await consumeCredit(db, visitor)).not.toBeNull();
    expect(await consumeCredit(db, visitor)).toBeNull();
    expect(await refundCredit(db, visitor)).toBe(1);
    expect(await consumeCredit(db, visitor)).toBe(0);
  });

  it("visitors do not share an allowance", async () => {
    expect(await consumeCredit(db, `${PREFIX}:a`)).toBe(2);
    expect(await consumeCredit(db, `${PREFIX}:b`)).toBe(2);
  });
});
