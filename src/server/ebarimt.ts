import "server-only";
import { desc, eq, inArray, and } from "drizzle-orm";
import { db, schema } from "@/db";
import { paymentDeps } from "./payments";

/** Last issued receipt of an order (bookkeeping fields only — there is no lottery to read). */
export async function issuedReceipt(orderId: number) {
  const [r] = await db()
    .select({ ddtd: schema.ebarimtReceipts.ddtd, amountMnt: schema.ebarimtReceipts.amountMnt, business: schema.ebarimtReceipts.business, issuedAt: schema.ebarimtReceipts.issuedAt })
    .from(schema.ebarimtReceipts)
    .where(and(eq(schema.ebarimtReceipts.orderId, orderId), inArray(schema.ebarimtReceipts.status, ["issued"])))
    .orderBy(desc(schema.ebarimtReceipts.id))
    .limit(1);
  return r ?? null;
}

export function ebarimtDeps() {
  const d = paymentDeps();
  return { db: d.db, verify: d.verify, alert: d.alert };
}
