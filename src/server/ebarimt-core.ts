// eBarimt receipts through Verify.MN (docs/ebarimt-receipt.md, OpenAPI 1.42.0).
// Deps are injected (no "server-only"), so integration tests drive a fake client.
//
// Rules from the docs that shape this file:
// - lottery and qrData come ONCE, in the issuing response; "өөрийн системд хадгалж болохгүй".
//   They are returned to the caller (who shows them right away) and never written anywhere.
//   So the receipt is issued inside the customer's own request (success page / order page);
//   cron only issues for customers who never came back, and the lottery is then lost
//   (phase 9 hands it to the confirmation email in the same run).
// - A replay with the same key returns lottery/qrData = null. If the customer's request got
//   such a replay (the first response was lost), return the receipt and issue a fresh one.
// - 424 THIRD_PARTY / RESULT_UNKNOWN → same key, same body (RESULT_UNKNOWN within 24 h).
// - Returns are whole-receipt only: a partial refund = return + new receipt for the rest.
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { STORE_NAME } from "@/lib/constants";
import { isVerifyError, VerifyError } from "@/lib/verifymn/errors";
import { serializeReceiptBody } from "@/lib/verifymn/live";
import type { IssueReceiptBody, VerifyClient } from "@/lib/verifymn/types";

type Exec = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export type EbarimtDeps = {
  db: Db;
  verify: VerifyClient;
  alert?: (message: string) => void;
};

async function rows<T>(x: Exec, q: SQL): Promise<T[]> {
  return (await x.execute(q)).rows as T[];
}

const orderNo = (id: number) => `ORD-${id}`;
/** Statuses in which the customer holds goods they paid for → a receipt must exist. */
export const RECEIPT_STATUSES = ["paid", "processing", "shipped", "delivered", "partially_refunded"] as const;
/** A key is answered for 24 h; after that the same key gives 422 (docs). */
const RESULT_UNKNOWN_GIVE_UP_HOURS = 24;
/** A claim older than this is considered abandoned (crashed request) and may be retried. */
const CLAIM_LEASE_SECONDS = 30;
/** Separate issued receipts per order, so a broken loop cannot burn the balance. */
const MAX_RECEIPTS_PER_ORDER = 6;

export type ShownReceipt = {
  ddtd: string;
  business: boolean;
  amount: number;
  vat: number;
  /** Present only in the response that issued the receipt — show it, never store it. */
  lottery: string | null;
  qrData: string | null;
};

export type EnsureResult =
  | { state: "issued"; receipt: ShownReceipt; fresh: boolean }
  | { state: "pending" } // being issued, or Verify asked us to retry later
  | { state: "failed"; error: string }
  | { state: "not_needed" };

type OrderRow = {
  id: number;
  status: string;
  total_mnt: number;
  shipping_mnt: number;
  refunded_mnt: number;
  ebarimt_type: "consumer" | "business";
  ebarimt_reg_no: string | null;
  ebarimt_consumer_no: string | null;
};

type ReceiptRow = {
  id: number;
  idempotency_key: string;
  request_body: string;
  status: "pending" | "issued" | "failed" | "returned" | "return_pending";
  ddtd: string | null;
  amount_mnt: number;
  vat: number | null;
  business: boolean;
  attempts: number;
  created_at: Date;
  claimed: boolean;
};

/**
 * Receipt body. Full receipt: one line per item + a shipping line, Σ = total (B6).
 * After a partial refund: one line for what the customer kept (docs: omit items → one line).
 */
export function buildReceiptBody(order: OrderRow, items: { name: string; options: { color?: string | null; size?: string | null }; unit_price_mnt: number; qty: number }[]): IssueReceiptBody {
  const amount = order.total_mnt - order.refunded_mnt;
  const who =
    order.ebarimt_type === "business" && order.ebarimt_reg_no
      ? { customerRegNo: order.ebarimt_reg_no }
      : order.ebarimt_consumer_no
        ? { consumerNo: order.ebarimt_consumer_no }
        : {};
  if (order.refunded_mnt > 0) {
    return { amount, ...who, name: `${STORE_NAME} ${orderNo(order.id)} — буцаалтын дараах үлдэгдэл`, paymentCode: "BANK_TRANSFER_QPAY" };
  }
  const lines = items.map((i) => {
    const opt = [i.options?.color, i.options?.size].filter(Boolean).join(", ");
    return { name: (opt ? `${i.name} (${opt})` : i.name).slice(0, 200), qty: i.qty, unitPrice: i.unit_price_mnt };
  });
  if (order.shipping_mnt > 0) lines.push({ name: "Хүргэлт", qty: 1, unitPrice: order.shipping_mnt });
  const sum = lines.reduce((n, l) => n + l.qty * l.unitPrice, 0);
  // Defensive: the order snapshot always adds up; if it ever does not, a single line is still valid.
  if (sum !== amount || lines.length > 100) {
    return { amount, ...who, name: `${STORE_NAME} ${orderNo(order.id)}`, paymentCode: "BANK_TRANSFER_QPAY" };
  }
  return { amount, ...who, items: lines, paymentCode: "BANK_TRANSFER_QPAY" };
}

const shown = (r: { ddtd: string; business: boolean; amount_mnt: number; vat: number | null }, lottery: string | null = null, qrData: string | null = null): ShownReceipt => ({
  ddtd: r.ddtd,
  business: r.business,
  amount: r.amount_mnt,
  vat: Number(r.vat ?? 0),
  lottery,
  qrData,
});

async function loadOrder(db: Db, orderId: number) {
  const [o] = await rows<OrderRow>(
    db,
    sql`SELECT id, status, total_mnt, shipping_mnt, refunded_mnt, ebarimt_type, ebarimt_reg_no, ebarimt_consumer_no FROM orders WHERE id = ${orderId}`,
  );
  return o ?? null;
}

/**
 * Makes sure the order has an issued receipt for what the customer paid and kept.
 * `interactive`: the customer is waiting for this response (lottery/QR will be shown).
 */
export async function ensureReceipt(deps: EbarimtDeps, orderId: number, opts: { interactive: boolean; timeoutMs?: number }): Promise<EnsureResult> {
  // A few rounds at most: resolve a stale pending receipt, return it if a refund changed
  // the amount, then issue the right one.
  for (let round = 0; round < 3; round++) {
    const step = await ensureStep(deps, orderId, opts);
    if (step !== "again") return step;
  }
  return { state: "pending" };
}

async function ensureStep(deps: EbarimtDeps, orderId: number, opts: { interactive: boolean; timeoutMs?: number }): Promise<EnsureResult | "again"> {
  const { db } = deps;
  const order = await loadOrder(db, orderId);
  if (!order || !(RECEIPT_STATUSES as readonly string[]).includes(order.status)) return { state: "not_needed" };
  const expected = order.total_mnt - order.refunded_mnt;
  if (expected <= 0) return { state: "not_needed" };

  const all = await rows<{ status: string }>(db, sql`SELECT status FROM ebarimt_receipts WHERE order_id = ${orderId}`);
  // An old receipt is still being returned: the new one waits (cron picks it up after).
  if (all.some((r) => r.status === "return_pending")) {
    const r = await processReturns(deps, orderId);
    if (r.waiting > 0) return { state: "pending" };
    return "again";
  }

  let [live] = await liveReceipt(db, orderId);
  if (live?.status === "issued") {
    if (live.amount_mnt !== expected) return markForReturn(db, live.id);
    return { state: "issued", receipt: shown({ ...live, ddtd: live.ddtd! }), fresh: false };
  }

  if (!live) {
    if (all.length >= MAX_RECEIPTS_PER_ORDER) return { state: "failed", error: "too_many_receipts" };
    const items = await rows<{ name: string; options: { color?: string | null; size?: string | null }; unit_price_mnt: number; qty: number }>(
      db,
      sql`SELECT name, options, unit_price_mnt, qty FROM order_items WHERE order_id = ${orderId} ORDER BY id`,
    );
    const body = buildReceiptBody(order, items);
    // ON CONFLICT DO NOTHING on the one-live-per-order index: a racing caller already made it.
    await db.execute(sql`
      INSERT INTO ebarimt_receipts (order_id, idempotency_key, request_body, amount_mnt, business)
      VALUES (${orderId}, ${`order-${orderId}-ebarimt-${all.length + 1}`}, ${serializeReceiptBody(body)}, ${body.amount}, ${!!body.customerRegNo})
      ON CONFLICT DO NOTHING`);
    [live] = await liveReceipt(db, orderId);
    if (!live) return { state: "pending" };
    if (live.status === "issued") return "again";
  }
  const res = await issuePending(deps, live, opts);
  // Issued under a body written before a refund: return it and go round again.
  if (res.state === "issued" && res.receipt.amount !== expected) return markForReturn(db, live.id);
  return res;
}

async function markForReturn(db: Db, receiptId: number): Promise<"again"> {
  await db.execute(sql`UPDATE ebarimt_receipts SET status = 'return_pending', updated_at = now() WHERE id = ${receiptId} AND status = 'issued'`);
  return "again";
}

async function liveReceipt(db: Db, orderId: number) {
  return rows<ReceiptRow>(
    db,
    sql`SELECT id, idempotency_key, request_body, status, ddtd, amount_mnt, vat, business, attempts, created_at,
               (updated_at > now() - make_interval(secs => ${CLAIM_LEASE_SECONDS}::int) AND attempts > 0) AS claimed
        FROM ebarimt_receipts WHERE order_id = ${orderId} AND status IN ('pending', 'issued')`,
  );
}

async function issuePending(deps: EbarimtDeps, r: ReceiptRow, opts: { interactive: boolean; timeoutMs?: number }): Promise<EnsureResult> {
  const { db } = deps;
  // Claim: only one caller talks to Verify for a given attempt (a second one would get the
  // replay and lose the lottery number). The lease expires if the claimer crashed.
  const claim = await rows(
    db,
    sql`UPDATE ebarimt_receipts SET attempts = attempts + 1, updated_at = now()
        WHERE id = ${r.id} AND status = 'pending' AND attempts = ${r.attempts}
          AND (attempts = 0 OR updated_at <= now() - make_interval(secs => ${CLAIM_LEASE_SECONDS}::int))
        RETURNING id`,
  );
  if (claim.length === 0) return { state: "pending" };

  try {
    const res = await deps.verify.issueReceipt(r.request_body, r.idempotency_key, { timeoutMs: opts.timeoutMs ?? 10_000 });
    await db.execute(sql`
      UPDATE ebarimt_receipts SET status = 'issued', ddtd = ${res.ddtd}, vat = ${res.vat}, issued_at = now(), error = NULL, updated_at = now()
      WHERE id = ${r.id}`);
    await db.execute(sql`INSERT INTO order_events (order_id, type, note, actor) VALUES (${await orderOf(db, r.id)}, 'ebarimt_issued', ${res.ddtd}, 'system')`);
    const receipt = shown({ ddtd: res.ddtd, business: r.business, amount_mnt: r.amount_mnt, vat: res.vat }, res.lottery, res.qrData);
    // Replay (first response lost) while the customer is waiting: docs say return + reissue.
    if (opts.interactive && !r.business && res.qrData === null) {
      const again = await reissueLost(deps, r, res.ddtd, opts);
      if (again) return again;
    }
    return { state: "issued", receipt, fresh: res.qrData !== null };
  } catch (e) {
    const err = isVerifyError(e) ? e : new VerifyError(0, "UNKNOWN", "unexpected");
    return onIssueError(deps, r, err);
  }
}

async function orderOf(db: Db, receiptId: number): Promise<number> {
  const [x] = await rows<{ order_id: number }>(db, sql`SELECT order_id FROM ebarimt_receipts WHERE id = ${receiptId}`);
  return x.order_id;
}

async function onIssueError(deps: EbarimtDeps, r: ReceiptRow, err: VerifyError): Promise<EnsureResult> {
  const { db } = deps;
  const orderId = await orderOf(db, r.id);
  const ageH = (Date.now() - new Date(r.created_at).getTime()) / 3_600_000;
  // Retry later with the same key: transport errors, 5xx, 424 THIRD_PARTY/RESULT_UNKNOWN,
  // 409 IN_PROGRESS, 429 — and owner-fixable account problems (balance, settings).
  const later = (err.retryable || err.needsOwner) && ageH < RESULT_UNKNOWN_GIVE_UP_HOURS;
  if (later) {
    await db.execute(sql`UPDATE ebarimt_receipts SET error = ${err.toLog()}, updated_at = now() WHERE id = ${r.id}`);
    // Alert once per receipt, not on every cron run.
    if (err.needsOwner && r.attempts === 0) deps.alert?.(`eBarimt олгож чадсангүй (${orderNo(orderId)}): ${err.toLog()}. Verify.MN-ийн тохиргоо/үлдэгдлийг шалгана уу.`);
    return { state: "pending" };
  }
  await db.execute(sql`UPDATE ebarimt_receipts SET status = 'failed', error = ${err.toLog()}, updated_at = now() WHERE id = ${r.id}`);
  await db.execute(sql`INSERT INTO order_events (order_id, type, note, actor) VALUES (${orderId}, 'ebarimt_failed', ${err.toLog()}, 'system')`);
  deps.alert?.(`eBarimt олголт бүтэлгүйтлээ (${orderNo(orderId)}): ${err.toLog()}. Гараар шалгах шаардлагатай.`);
  return { state: "failed", error: err.toLog() };
}

/** Returns the replayed receipt and issues a new one under the next key (lottery visible). */
async function reissueLost(deps: EbarimtDeps, r: ReceiptRow, ddtd: string, opts: { interactive: boolean; timeoutMs?: number }): Promise<EnsureResult | null> {
  const { db } = deps;
  const orderId = await orderOf(db, r.id);
  const count = await rows<{ n: number }>(db, sql`SELECT count(*)::int AS n FROM ebarimt_receipts WHERE order_id = ${orderId}`);
  if (count[0].n >= MAX_RECEIPTS_PER_ORDER) return null;
  try {
    await deps.verify.returnReceipt(ddtd, { timeoutMs: opts.timeoutMs ?? 10_000 });
  } catch (e) {
    if (!(isVerifyError(e) && e.code === "ALREADY_RETURNED")) return null; // keep the valid receipt
  }
  await db.execute(sql`UPDATE ebarimt_receipts SET status = 'returned', returned_at = now(), error = 'reissued_lost_response', updated_at = now() WHERE id = ${r.id}`);
  await db.execute(sql`INSERT INTO order_events (order_id, type, note, actor) VALUES (${orderId}, 'ebarimt_returned', ${`${ddtd} (хариу алдагдсан тул дахин олгов)`}, 'system')`);
  const again = await ensureReceipt(deps, orderId, { ...opts, interactive: false });
  return again.state === "issued" ? again : null;
}

/**
 * Sends DELETE for receipts marked return_pending (after a refund). Idempotent; cron retries.
 * Returns how many are still waiting.
 */
export async function processReturns(deps: EbarimtDeps, orderId?: number): Promise<{ returned: number; waiting: number }> {
  const { db } = deps;
  const list = await rows<{ id: number; order_id: number; ddtd: string | null }>(
    db,
    orderId === undefined
      ? sql`SELECT id, order_id, ddtd FROM ebarimt_receipts WHERE status = 'return_pending' ORDER BY updated_at LIMIT 20`
      : sql`SELECT id, order_id, ddtd FROM ebarimt_receipts WHERE status = 'return_pending' AND order_id = ${orderId}`,
  );
  let returned = 0;
  let waiting = 0;
  for (const r of list) {
    try {
      if (r.ddtd) await deps.verify.returnReceipt(r.ddtd, { timeoutMs: 10_000 });
    } catch (e) {
      const err = isVerifyError(e) ? e : new VerifyError(0, "UNKNOWN", "unexpected");
      if (err.code !== "ALREADY_RETURNED") {
        await db.execute(sql`UPDATE ebarimt_receipts SET error = ${err.toLog()}, updated_at = now() WHERE id = ${r.id}`);
        if (err.code === "NOT_FOUND" || (!err.retryable && !err.needsOwner)) {
          deps.alert?.(`eBarimt буцаалт бүтэлгүйтлээ (${orderNo(r.order_id)}, ${r.ddtd}): ${err.toLog()}.`);
        }
        waiting++;
        continue;
      }
    }
    await db.execute(sql`UPDATE ebarimt_receipts SET status = 'returned', returned_at = now(), error = NULL, updated_at = now() WHERE id = ${r.id}`);
    await db.execute(sql`INSERT INTO order_events (order_id, type, note, actor) VALUES (${r.order_id}, 'ebarimt_returned', ${r.ddtd}, 'system')`);
    returned++;
  }
  return { returned, waiting };
}

/** Cron: returns first, then stale pending receipts, then paid orders nobody came back for. */
export async function reconcileReceipts(deps: EbarimtDeps, opts: { graceMinutes?: number; batch?: number } = {}) {
  const { db } = deps;
  const out = { returned: 0, issued: 0, pending: 0, failed: 0 };
  out.returned = (await processReturns(deps)).returned;
  const orders = await rows<{ id: number }>(
    db,
    sql`
    SELECT o.id FROM orders o
    WHERE o.status IN ('paid', 'processing', 'shipped', 'delivered', 'partially_refunded')
      AND o.total_mnt > o.refunded_mnt
      AND o.paid_at < now() - make_interval(mins => ${opts.graceMinutes ?? 15}::int)
      -- Older gaps are not guessed at by a machine: the dashboard lists them for the admin.
      AND o.paid_at > now() - interval '3 days'
      AND NOT EXISTS (SELECT 1 FROM ebarimt_receipts r WHERE r.order_id = o.id AND r.status IN ('issued', 'failed', 'return_pending'))
      AND NOT EXISTS (SELECT 1 FROM ebarimt_receipts r WHERE r.order_id = o.id AND r.status = 'pending'
                      AND r.updated_at > now() - interval '2 minutes')
    ORDER BY o.paid_at LIMIT ${opts.batch ?? 20}`,
  );
  for (const o of orders) {
    try {
      const r = await ensureReceipt(deps, o.id, { interactive: false });
      if (r.state === "issued") out.issued++;
      else if (r.state === "pending") out.pending++;
      else if (r.state === "failed") out.failed++;
    } catch {
      out.failed++;
    }
  }
  return out;
}
