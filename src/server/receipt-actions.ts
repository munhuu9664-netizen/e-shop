"use server";

import QRCode from "qrcode";
import { db } from "@/db";
import { requireUser } from "@/lib/auth/session";
import type { ReceiptView } from "@/lib/receipt-types";
import { ensureReceipt } from "./ebarimt-core";
import { ebarimtDeps } from "./ebarimt";
import { getOrderForUser } from "./orders";
import { rateLimit } from "./payments-core";

/**
 * Issues (if needed) and shows the order's eBarimt receipt inside the customer's own request,
 * as the docs require. The lottery number and QR content are returned to the browser once and
 * are never written to the database or logs. A POST (server action), so prefetching can never
 * trigger it and swallow the one-time response.
 */
export async function showReceiptAction(orderId: number): Promise<ReceiptView> {
  if (!Number.isSafeInteger(orderId)) return { state: "not_needed" };
  const user = await requireUser(`/account/orders/${orderId}`);
  const order = await getOrderForUser(orderId, user.id);
  if (!order) return { state: "not_needed" };
  if (!(await rateLimit(db(), `receipt:${user.id}`, 10, 60))) return { state: "pending" };

  let r;
  try {
    r = await ensureReceipt(ebarimtDeps(), order.id, { interactive: true, timeoutMs: 10_000 });
  } catch {
    return { state: "pending" }; // cron retries
  }
  if (r.state !== "issued") return { state: r.state };
  const qrSrc = r.receipt.qrData
    ? `data:image/svg+xml;utf8,${encodeURIComponent(await QRCode.toString(r.receipt.qrData, { type: "svg", margin: 1, errorCorrectionLevel: "M" }))}`
    : null;
  return {
    state: "issued",
    ddtd: r.receipt.ddtd,
    business: r.receipt.business,
    amount: r.receipt.amount,
    vat: r.receipt.vat,
    lottery: r.receipt.lottery,
    qrSrc,
  };
}
