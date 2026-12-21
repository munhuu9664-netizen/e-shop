// Admin order operations: fulfilment transitions, refunds, cancel. Deps injected for tests.
//
// State machine (plan §1.3) — admins can NEVER set `paid` (only markPaid can), and
// cannot jump steps:
//   paid → processing → shipped (carrier + tracking required) → delivered
//   pending → cancelled (stock back)
//   refunds: partial on paid/processing/shipped keeps the fulfilment status (refunded_mnt
//   shows it) so the rest can still ship; partial on delivered → partially_refunded;
//   full → refunded. A cancelled order that was paid late (paid_needs_refund /
//   amount_mismatch) can be refunded too; its status stays cancelled.
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { processReturns, ensureReceipt, type EbarimtDeps } from "./ebarimt-core";
import { enqueueOrderEmail } from "./email-core";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Exec = Db | Tx;
async function rows<T>(x: Exec, q: SQL): Promise<T[]> {
  return (await x.execute(q)).rows as T[];
}

export const FULFILMENT_NEXT: Record<string, "processing" | "shipped" | "delivered" | undefined> = {
  paid: "processing",
  processing: "shipped",
  shipped: "delivered",
};

export type AdvanceInput = { orderId: number; to: "processing" | "shipped" | "delivered"; carrier?: string; trackingNumber?: string; adminId: string };
export type AdvanceResult = { ok: true } | { ok: false; error: "not_found" | "invalid_transition" | "tracking_required" };

export async function advanceOrder(db: Db, input: AdvanceInput): Promise<AdvanceResult> {
  const carrier = input.carrier?.trim().slice(0, 100) ?? "";
  const tracking = input.trackingNumber?.trim().slice(0, 100) ?? "";
  if (input.to === "shipped" && (!carrier || !tracking)) return { ok: false, error: "tracking_required" };
  return db.transaction(async (tx) => {
    const [o] = await rows<{ status: string }>(tx, sql`SELECT status FROM orders WHERE id = ${input.orderId} FOR UPDATE`);
    if (!o) return { ok: false, error: "not_found" } as const;
    if (FULFILMENT_NEXT[o.status] !== input.to) return { ok: false, error: "invalid_transition" } as const;
    if (input.to === "shipped") {
      await tx.execute(sql`UPDATE orders SET status = 'shipped', carrier = ${carrier}, tracking_number = ${tracking}, updated_at = now() WHERE id = ${input.orderId}`);
    } else {
      await tx.execute(sql`UPDATE orders SET status = ${input.to}::order_status, updated_at = now() WHERE id = ${input.orderId}`);
    }
    await tx.execute(sql`
      INSERT INTO order_events (order_id, status, type, note, actor)
      VALUES (${input.orderId}, ${input.to}::order_status, 'status_changed', ${input.to === "shipped" ? `${carrier} · ${tracking}` : null}, ${`admin:${input.adminId}`})`);
    // Customer emails for shipped (tracking) and delivered; sent after the response (outbox).
    if (input.to === "shipped") await enqueueOrderEmail(tx, input.orderId, "order_shipped");
    if (input.to === "delivered") await enqueueOrderEmail(tx, input.orderId, "order_delivered");
    return { ok: true } as const;
  });
}

// ---------------------------------------------------------------------------
// Refunds — bookkeeping only: the admin transfers the money by bank (C3, C4)
// ---------------------------------------------------------------------------
export type RefundInput = {
  orderId: number;
  amountMnt: number;
  reason: string;
  bankReference: string;
  restock: { itemId: number; qty: number }[];
  adminId: string;
};
export type RefundError = "not_found" | "not_refundable" | "amount_invalid" | "amount_exceeds" | "duplicate_reference" | "bad_restock" | "reason_required" | "reference_required";
export type RefundResult = { ok: true; refundId: number; status: string; refundedMnt: number } | { ok: false; error: RefundError };

const REFUNDABLE = ["paid", "processing", "shipped", "delivered", "partially_refunded"];

class Abort extends Error {
  constructor(readonly code: RefundError) {
    super(code);
  }
}

export async function recordRefund(deps: EbarimtDeps, input: RefundInput): Promise<RefundResult> {
  const reason = input.reason.trim().slice(0, 500);
  const ref = input.bankReference.trim().slice(0, 100);
  if (!reason) return { ok: false, error: "reason_required" };
  if (!ref) return { ok: false, error: "reference_required" };
  if (!Number.isSafeInteger(input.amountMnt) || input.amountMnt <= 0) return { ok: false, error: "amount_invalid" };

  let out: { refundId: number; status: string; refundedMnt: number };
  try {
    out = await deps.db.transaction(async (tx) => {
      const [o] = await rows<{ status: string; total_mnt: number; refunded_mnt: number }>(
        tx,
        sql`SELECT status, total_mnt, refunded_mnt FROM orders WHERE id = ${input.orderId} FOR UPDATE`,
      );
      if (!o) throw new Abort("not_found");
      let lateCancelled = false;
      if (!REFUNDABLE.includes(o.status)) {
        // Money arrived for an order that had already been cancelled (C2).
        const [p] = await rows<{ n: number }>(
          tx,
          sql`SELECT count(*)::int AS n FROM payments WHERE order_id = ${input.orderId} AND status IN ('paid_needs_refund', 'amount_mismatch')`,
        );
        if (o.status !== "cancelled" || p.n === 0) throw new Abort("not_refundable");
        lateCancelled = true;
      }
      const remaining = o.total_mnt - o.refunded_mnt;
      if (input.amountMnt > remaining) throw new Abort("amount_exceeds");

      // Restock chosen lines (never on a cancelled order: its stock is already back).
      const restock = input.restock.filter((r) => r.qty > 0);
      if (lateCancelled && restock.length) throw new Abort("bad_restock");
      for (const r of restock) {
        if (!Number.isSafeInteger(r.qty)) throw new Abort("bad_restock");
        const it = await rows<{ variant_id: number | null }>(
          tx,
          sql`UPDATE order_items SET restocked_qty = restocked_qty + ${r.qty}::int
              WHERE id = ${r.itemId} AND order_id = ${input.orderId} AND restocked_qty + ${r.qty}::int <= qty
              RETURNING variant_id`,
        );
        if (it.length === 0) throw new Abort("bad_restock");
        if (it[0].variant_id !== null) {
          await tx.execute(sql`UPDATE product_variants SET stock = stock + ${r.qty}::int WHERE id = ${it[0].variant_id}`);
        }
      }

      const [refund] = await rows<{ id: number }>(
        tx,
        sql`INSERT INTO refunds (order_id, amount_mnt, reason, bank_reference, created_by)
            VALUES (${input.orderId}, ${input.amountMnt}, ${reason}, ${ref}, ${input.adminId})
            ON CONFLICT (bank_reference) DO NOTHING RETURNING id`,
      );
      if (!refund) throw new Abort("duplicate_reference");

      const refunded = o.refunded_mnt + input.amountMnt;
      const full = refunded === o.total_mnt;
      const status = lateCancelled ? "cancelled" : full ? "refunded" : o.status === "delivered" ? "partially_refunded" : o.status;
      await tx.execute(sql`UPDATE orders SET refunded_mnt = ${refunded}, status = ${status}::order_status, updated_at = now() WHERE id = ${input.orderId}`);
      const actor = `admin:${input.adminId}`;
      await tx.execute(sql`
        INSERT INTO order_events (order_id, type, note, actor)
        VALUES (${input.orderId}, 'refund_recorded', ${`${input.amountMnt}₮ · ${ref} · ${reason}`}, ${actor})`);
      if (status !== o.status) {
        await tx.execute(sql`INSERT INTO order_events (order_id, status, type, actor) VALUES (${input.orderId}, ${status}::order_status, 'status_changed', ${actor})`);
      }
      if (restock.length) {
        await tx.execute(sql`
          INSERT INTO order_events (order_id, type, note, actor)
          VALUES (${input.orderId}, 'restocked', ${restock.map((r) => `#${r.itemId}×${r.qty}`).join(", ")}, ${actor})`);
      }
      // The issued receipt no longer matches what the customer paid and kept → return it.
      // (A still-pending one may already exist at eBarimt: ensureReceipt resolves it with its
      // own key first and then returns it as well, because its amount will not match.)
      await tx.execute(sql`UPDATE ebarimt_receipts SET status = 'return_pending', updated_at = now() WHERE order_id = ${input.orderId} AND status = 'issued'`);
      await enqueueOrderEmail(tx, input.orderId, "order_refunded", { key: `order_refunded:${refund.id}`, payload: { amountMnt: input.amountMnt, refundedMnt: refunded } });
      return { refundId: refund.id, status, refundedMnt: refunded };
    });
  } catch (e) {
    if (e instanceof Abort) return { ok: false, error: e.code };
    throw e;
  }

  // eBarimt outside the transaction (network). Failures stay queued for cron.
  try {
    // ensureReceipt returns the old receipt first, then issues one for what is left.
    if (out.status === "refunded" || out.status === "cancelled") await processReturns(deps, input.orderId);
    else await ensureReceipt(deps, input.orderId, { interactive: false });
  } catch {
    /* cron retries */
  }
  return { ok: true, ...out };
}
