"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { requireAdmin } from "@/lib/auth/session";
import { advanceOrder, recordRefund, type RefundError } from "./admin-core";
import { ebarimtDeps } from "./ebarimt";
import { cancelPendingOrder, rateLimit } from "./payments-core";
import { sql } from "drizzle-orm";

export type ActionState = { ok?: boolean; error?: string; fields?: Record<string, string> } | null;


const advanceSchema = z.object({
  orderId: z.coerce.number().int().positive(),
  to: z.enum(["processing", "shipped", "delivered"]),
  carrier: z.string().optional(),
  trackingNumber: z.string().optional(),
});

export async function advanceOrderAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin("/admin/orders");
  const p = advanceSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Буруу хүсэлт." };
  const r = await advanceOrder(db(), { ...p.data, adminId: admin.id });
  refresh();
  if (r.ok) return { ok: true };
  return {
    error:
      r.error === "tracking_required"
        ? "Тээвэрлэгч болон tracking дугаарыг оруулна уу."
        : r.error === "invalid_transition"
          ? "Энэ төлөвөөс ийш шилжих боломжгүй (хуудсыг шинэчилнэ үү)."
          : "Захиалга олдсонгүй.",
    fields: r.error === "tracking_required" ? { trackingNumber: "Заавал" } : undefined,
  };
}

/** Only unpaid orders can be cancelled; paid ones go through a refund. Stock comes back. */
export async function cancelPendingAction(orderId: number): Promise<ActionState> {
  const admin = await requireAdmin("/admin/orders");
  const ok = await cancelPendingOrder(db(), orderId, "admin_cancelled", `admin:${admin.id}`);
  refresh();
  return ok ? { ok: true } : { error: "Зөвхөн төлбөр хүлээж буй захиалгыг цуцална. Төлөгдсөн бол буцаалт бүртгэнэ үү." };
}

const REFUND_MESSAGES: Record<RefundError, string> = {
  not_found: "Захиалга олдсонгүй.",
  not_refundable: "Энэ захиалгад буцаалт бүртгэх боломжгүй.",
  amount_invalid: "Дүн 1₮-өөс их бүхэл тоо байна.",
  amount_exceeds: "Дүн буцаах боломжтой үлдэгдлээс их байна.",
  duplicate_reference: "Энэ гүйлгээний дугаар өмнө нь бүртгэгдсэн байна.",
  bad_restock: "Нөөцөд буцаах тоо буруу байна.",
  reason_required: "Шалтгаанаа бичнэ үү.",
  reference_required: "Банкны гүйлгээний дугаарыг оруулна уу.",
};

export async function refundAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin("/admin/orders");
  if (!(await rateLimit(db(), `refund:${admin.id}`, 20, 60))) return { error: "Хэт олон хүсэлт. Түр хүлээнэ үү." };
  const orderId = Number(form.get("orderId"));
  const amount = Number(String(form.get("amount") ?? "").replace(/[\s,₮]/g, ""));
  const restock: { itemId: number; qty: number }[] = [];
  for (const [k, v] of form.entries()) {
    const m = /^restock-(\d+)$/.exec(k);
    const qty = Number(v);
    if (m && Number.isSafeInteger(qty) && qty > 0) restock.push({ itemId: Number(m[1]), qty });
  }
  if (!Number.isSafeInteger(orderId)) return { error: "Буруу хүсэлт." };
  const r = await recordRefund(ebarimtDeps(), {
    orderId,
    amountMnt: amount,
    reason: String(form.get("reason") ?? ""),
    bankReference: String(form.get("bankReference") ?? ""),
    restock,
    adminId: admin.id,
  });
  refresh();
  if (restock.length) updateTag("products"); // storefront stock
  if (r.ok) return { ok: true };
  const field = { amount_invalid: "amount", amount_exceeds: "amount", duplicate_reference: "bankReference", reference_required: "bankReference", reason_required: "reason", bad_restock: "restock" }[
    r.error as string
  ];
  return { error: REFUND_MESSAGES[r.error], fields: field ? { [field]: REFUND_MESSAGES[r.error] } : undefined };
}

const stockSchema = z.object({
  variantId: z.coerce.number().int().positive(),
  stock: z.coerce.number().int().min(0).max(1_000_000),
  threshold: z.coerce.number().int().min(0).max(100_000),
});

/** Inventory inline edit (saved on blur). */
export async function updateStockAction(input: { variantId: number; stock: number; threshold: number }): Promise<ActionState> {
  const admin = await requireAdmin("/admin/inventory");
  const p = stockSchema.safeParse(input);
  if (!p.success) return { error: "Нөөц 0-ээс их бүхэл тоо байна." };
  const r = await db().execute(sql`
    UPDATE product_variants SET stock = ${p.data.stock}, low_stock_threshold = ${p.data.threshold}
    WHERE id = ${p.data.variantId} RETURNING id`);
  if (!r.rows.length) return { error: "Хувилбар олдсонгүй." };
  console.info(`[inventory] variant ${p.data.variantId} set to ${p.data.stock} by admin:${admin.id}`);
  updateTag("products");
  return { ok: true };
}
