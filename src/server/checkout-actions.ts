"use server";

import { and, desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { PROVINCES, ULAANBAATAR, UB_DISTRICTS } from "@/lib/shipping";
import { signatureHeader } from "@/lib/verifymn/signature";
import { payMockInvoice } from "@/lib/verifymn/mock";
import { loadShopState } from "./cart";
import { getOrderForUser } from "./orders";
import { cancelPendingOrder, handleQpayCallback, placeOrder, rateLimit, type CheckoutError } from "./payments-core";
import { callbackSecrets, paymentDeps, verifyMode } from "./payments";

/** `values` refills the form: React resets uncontrolled fields after an action. */
export type CheckoutFormState = { error?: string; fields?: Record<string, string>; values?: Record<string, string> } | null;

const schemaForm = z
  .object({
    name: z.string().trim().min(1, "Нэрээ оруулна уу.").max(80),
    phone: z.string().trim().regex(/^[6-9]\d{7}$/, "Утасны дугаар 8 оронтой байна (жишээ нь 99112233)."),
    province: z.string().refine((p) => (PROVINCES as readonly string[]).includes(p), "Аймаг / хотоо сонгоно уу."),
    district: z.string().trim().min(1, "Дүүрэг / сумаа оруулна уу.").max(80),
    khoroo: z.string().trim().min(1, "Хороо / багаа оруулна уу.").max(40),
    detail: z.string().trim().min(5, "Дэлгэрэнгүй хаягаа бичнэ үү (байр, орц, тоот).").max(300),
    method: z.enum(["standard", "express", "rural"], { message: "Хүргэлтийн төрлөө сонгоно уу." }),
    ebarimtType: z.enum(["consumer", "business"]),
    regNo: z.string().trim().optional(),
    consumerNo: z.string().trim().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.province === ULAANBAATAR && !(UB_DISTRICTS as readonly string[]).includes(v.district))
      ctx.addIssue({ code: "custom", path: ["district"], message: "Дүүргээ жагсаалтаас сонгоно уу." });
    if (v.ebarimtType === "business" && !/^\d{7}$/.test(v.regNo ?? ""))
      ctx.addIssue({ code: "custom", path: ["regNo"], message: "Байгууллагын регистр 7 оронтой байна." });
    if (v.ebarimtType === "consumer" && v.consumerNo && !/^\d{8}$/.test(v.consumerNo))
      ctx.addIssue({ code: "custom", path: ["consumerNo"], message: "eBarimt-ын код 8 оронтой байна." });
  });

const MESSAGES: Record<CheckoutError, string> = {
  empty_cart: "Сагс хоосон байна.",
  unavailable: "Сагсан дахь зарим бараа одоо худалдаалагдахгүй байна. Сагсаа шалгана уу.",
  out_of_stock: "Нөөц хүрэлцэхгүй байна",
  shipping_not_allowed: "Энэ хаяг руу сонгосон хүргэлт боломжгүй. Том тавилгыг зөвхөн Улаанбаатарт хүргэнэ.",
  amount_range: "Захиалгын дүн QPay-ийн хязгаараас (100₮ – 100,000,000₮) гадуур байна.",
  payment_unavailable: "Төлбөрийн систем түр ажиллахгүй байна. Бид мэдэгдэл авсан тул удахгүй засна. Нөөц хадгалагдаагүй тул дараа дахин оролдоно уу.",
  payment_failed: "Төлбөрийн нэхэмжлэх үүсгэж чадсангүй. Түр хүлээгээд дахин оролдоно уу.",
};

export async function placeOrderAction(_prev: CheckoutFormState, form: FormData): Promise<CheckoutFormState> {
  const user = await requireUser("/checkout");
  const raw = Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  const parsed = schemaForm.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[String(i.path[0])] ??= i.message;
    return { error: "Мэдээллээ шалгана уу.", fields, values: raw };
  }
  if (!(await rateLimit(db(), `checkout:${user.id}`, 5, 60))) return { error: "Хэт олон оролдлого. Нэг минутын дараа дахин оролдоно уу.", values: raw };

  const { lines } = await loadShopState(user);
  const v = parsed.data;
  const result = await placeOrder(paymentDeps(), {
    userId: user.id,
    email: user.email,
    phone: v.phone,
    lines: lines.map((l) => ({ variantId: l.variantId, qty: l.qty })),
    address: { name: v.name, phone: v.phone, province: v.province, district: v.district, khoroo: v.khoroo, detail: v.detail },
    method: v.method,
    ebarimt: { type: v.ebarimtType, regNo: v.regNo || null, consumerNo: v.consumerNo || null },
  });
  if (!result.ok) {
    const msg = MESSAGES[result.error];
    return { error: result.error === "out_of_stock" && result.detail ? `${msg}: ${result.detail}` : msg, values: raw };
  }
  redirect(`/checkout/pay/${result.orderId}`);
}

export async function cancelOrderAction(orderId: number): Promise<void> {
  const user = await requireUser(`/checkout/pay/${orderId}`);
  const order = await getOrderForUser(orderId, user.id);
  if (!order) redirect("/account");
  if (order.status === "pending") await cancelPendingOrder(db(), order.id, "customer_cancelled", "customer");
  redirect(`/checkout/cancel?order=${order.id}`);
}

/**
 * Mock mode only: plays the customer's bank app (marks the fake invoice paid) and the
 * Verify.MN server (sends the signed callback to our own callback route).
 */
export async function mockPayAction(orderId: number): Promise<{ ok: boolean; message?: string }> {
  if (verifyMode() !== "mock" || process.env.VERCEL_ENV === "production") return { ok: false, message: "Зөвхөн демо горимд." };
  const user = await requireUser(`/checkout/pay/${orderId}`);
  const order = await getOrderForUser(orderId, user.id);
  if (!order) return { ok: false };
  const [pay] = await db()
    .select({ invoiceId: schema.payments.invoiceId })
    .from(schema.payments)
    .where(and(eq(schema.payments.orderId, order.id), eq(schema.payments.status, "open")))
    .orderBy(desc(schema.payments.id))
    .limit(1);
  if (!pay?.invoiceId) return { ok: false, message: "Нээлттэй нэхэмжлэх алга." };
  const inv = await payMockInvoice(db(), pay.invoiceId);
  if (!inv) return { ok: false, message: "Нэхэмжлэхийн хугацаа дууссан." };

  // Same request Verify.MN would send (callbackUrl + invoiceId, status, amount, paidAt, signed),
  // handed to the real callback handler in-process: no outbound request, no Host-header SSRF.
  const cb = new URL(inv.callbackUrl ?? `/api/verify/qpay/callback?order=${order.id}`, "http://localhost");
  const q = new URLSearchParams(cb.search);
  q.set("invoiceId", inv.invoiceId);
  q.set("status", "PAID");
  q.set("amount", String(inv.amountMnt));
  q.set("paidAt", (inv.paidAt ?? new Date()).toISOString());
  const pathAndQuery = `${cb.pathname}?${q.toString()}`;
  const secret = callbackSecrets().find(Boolean)!;
  const r = await handleQpayCallback(paymentDeps(), {
    url: `http://localhost${pathAndQuery}`,
    signature: signatureHeader(secret, Math.floor(Date.now() / 1000), pathAndQuery),
    secrets: callbackSecrets(),
  });
  return r.status === 200 ? { ok: true } : { ok: false, message: "Төлбөр баталгаажуулж чадсангүй — төлөв polling-оор шинэчлэгдэнэ." };
}
