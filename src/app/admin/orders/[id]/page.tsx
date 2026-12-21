import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CancelPendingButton, FulfilmentActions, ResendEmailButton } from "@/components/admin/order-actions";
import { RefundDialog } from "@/components/admin/refund-dialog";
import { PAYMENT_STATUS_LABEL, RECEIPT_STATUS_LABEL, StatusBadge } from "@/components/admin/status-badge";
import { requireAdmin } from "@/lib/auth/session";
import { formatMnt } from "@/lib/money";
import { ORDER_STATUS_LABEL } from "@/lib/order-status";
import { SHIPPING_LABELS } from "@/lib/shipping";
import { adminOrder, orderEmails } from "@/server/admin";
import { FULFILMENT_NEXT } from "@/server/admin-core";
import { EMAIL_KIND_LABEL, type EmailKind } from "@/server/email-core";
import { parseOrderNumber } from "@/server/orders";

export async function generateMetadata({ params }: PageProps<"/admin/orders/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: `ORD-${parseOrderNumber(id) ?? "?"}` };
}

const EVENT_LABEL: Record<string, string> = {
  created: "Захиалга үүсэв",
  status_changed: "Төлөв өөрчлөгдөв",
  refund_recorded: "Буцаалт бүртгэв",
  restocked: "Нөөцөд буцаав",
  ebarimt_issued: "eBarimt олгов",
  ebarimt_returned: "eBarimt буцаав",
  ebarimt_failed: "eBarimt амжилтгүй",
  payment_needs_refund: "Хожуу төлбөр — буцаах шаардлагатай",
  email_sent: "Имэйл илгээв",
  email_failed: "Имэйл илгээж чадсангүй",
  email_requested: "Имэйл дахин илгээхийг хүсэв",
};
const EMAIL_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "Хүлээгдэж буй", className: "text-amber-700" },
  sent: { label: "Илгээсэн", className: "text-emerald-700" },
  failed: { label: "Амжилтгүй", className: "text-rose-700" },
  skipped: { label: "Илгээгээгүй", className: "text-muted-foreground" },
};
const SKIP_REASON: Record<string, string> = {
  blocked_recipient: "туршилтын хаяг",
  not_configured: "Resend тохируулаагүй",
  no_recipient: "хүлээн авагчгүй",
  nothing_to_send: "илгээх зүйлгүй",
};
const eventNote = (type: string, note: string) =>
  type.startsWith("email_") ? (EMAIL_KIND_LABEL[note.split(":")[0] as EmailKind] ?? note) + (note.includes(":") ? note.slice(note.indexOf(":")) : "") : (CANCEL_REASON[note] ?? note);
const CANCEL_REASON: Record<string, string> = {
  hold_expired: "Төлбөрийн хугацаа дууссан",
  customer_cancelled: "Хэрэглэгч цуцалсан",
  admin_cancelled: "Админ цуцалсан",
  replaced_by_new_checkout: "Шинэ захиалгаар солигдсон",
  payment_create_failed: "Нэхэмжлэх үүсгэж чадаагүй",
};
const when = (d: Date | null) =>
  d ? new Date(d).toLocaleString("mn-MN", { timeZone: "Asia/Ulaanbaatar", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

export default async function AdminOrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/orders/${encodeURIComponent(id)}`);
  const orderId = parseOrderNumber(id);
  const o = orderId ? await adminOrder(orderId) : null;
  if (!o) notFound();
  const emails = await orderEmails(o.id);

  const remaining = o.total_mnt - o.refunded_mnt;
  const lateMoney = o.payments.some((p) => p.status === "paid_needs_refund" || p.status === "amount_mismatch");
  const refundable = remaining > 0 && (["paid", "processing", "shipped", "delivered", "partially_refunded"].includes(o.status) || (o.status === "cancelled" && lateMoney));
  const a = o.shipping_address;

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <Link href="/admin/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Захиалгууд
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-3xl">ORD-{o.id}</h1>
          <StatusBadge status={o.status} className="text-sm" />
          {o.refunded_mnt > 0 && o.status !== "refunded" && <span className="text-sm text-rose-700">−{formatMnt(o.refunded_mnt)} буцаасан</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {o.status === "pending" && <CancelPendingButton orderId={o.id} />}
          {refundable && (
            <RefundDialog
              orderId={o.id}
              remaining={remaining}
              allowRestock={o.status !== "cancelled"}
              items={o.items.map((i) => ({ id: i.id, name: i.name, qty: i.qty, restocked: i.restocked_qty, unitPrice: i.unit_price_mnt }))}
            />
          )}
        </div>
      </div>
      {o.status === "cancelled" && o.cancel_reason && <p className="text-sm text-muted-foreground">Шалтгаан: {CANCEL_REASON[o.cancel_reason] ?? o.cancel_reason}</p>}

      <FulfilmentActions orderId={o.id} next={FULFILMENT_NEXT[o.status] ?? null} />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <section className="rounded-2xl border bg-card">
            <ul className="divide-y">
              {o.items.map((it) => (
                <li key={it.id} className="flex items-center gap-4 p-4 text-sm">
                  <div className="min-w-0 flex-1">
                    {it.product_id ? (
                      <Link href={`/admin/products/${it.product_id}`} className="hover:underline">
                        {it.name}
                      </Link>
                    ) : (
                      it.name
                    )}
                    <div className="text-xs text-muted-foreground">
                      {[it.options?.color, it.options?.size].filter(Boolean).join(" · ")} · {it.sku}
                      {it.restocked_qty > 0 && <span className="ml-2 text-amber-700">{it.restocked_qty} ш нөөцөд буцсан</span>}
                    </div>
                  </div>
                  <span className="text-muted-foreground">
                    {formatMnt(it.unit_price_mnt)} × {it.qty}
                  </span>
                  <span className="w-28 text-right tabular-nums">{formatMnt(it.unit_price_mnt * it.qty)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Барааны дүн</dt>
                <dd className="tabular-nums">{formatMnt(o.subtotal_mnt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Хүргэлт ({SHIPPING_LABELS[o.shipping_method as keyof typeof SHIPPING_LABELS]?.title ?? o.shipping_method})</dt>
                <dd className="tabular-nums">{formatMnt(o.shipping_mnt)}</dd>
              </div>
              <div className="flex justify-between text-base">
                <dt>Нийт</dt>
                <dd className="tabular-nums" data-testid="admin-order-total">{formatMnt(o.total_mnt)}</dd>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <dt>НӨАТ (багтсан)</dt>
                <dd className="tabular-nums">{formatMnt(o.tax_mnt)}</dd>
              </div>
              {o.refunded_mnt > 0 && (
                <div className="flex justify-between text-rose-700">
                  <dt>Буцаасан</dt>
                  <dd className="tabular-nums">−{formatMnt(o.refunded_mnt)}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="space-y-3 rounded-2xl border bg-card p-5">
            <h2 className="font-medium">Түүх</h2>
            <ol className="space-y-3 text-sm" data-testid="order-activity">
              {o.events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-caramel" />
                  <div className="min-w-0">
                    <p>
                      {e.type === "status_changed" && e.status ? ORDER_STATUS_LABEL[e.status] ?? e.status : EVENT_LABEL[e.type] ?? e.type}
                      {e.note && <span className="ml-2 text-muted-foreground">{eventNote(e.type, e.note)}</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {when(e.created_at)} · {e.actorLabel}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-6 text-sm">
          <section className="space-y-2 rounded-2xl border bg-card p-5">
            <h2 className="font-medium">Хэрэглэгч</h2>
            <p>{a.name}</p>
            <p className="text-muted-foreground">{o.email}</p>
            <p className="text-muted-foreground">{o.phone}</p>
            <h3 className="pt-2 font-medium">Хүргэлтийн хаяг</h3>
            <p className="text-muted-foreground">
              {a.province}, {a.district}, {a.khoroo}
              <br />
              {a.detail}
            </p>
            {o.carrier && (
              <p>
                {o.carrier} · <span className="font-mono">{o.tracking_number}</span>
              </p>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border bg-card p-5" data-testid="admin-emails">
            <h2 className="font-medium">Имэйл</h2>
            {emails.map((m) => {
              const st = EMAIL_STATUS[m.status] ?? { label: m.status, className: "" };
              return (
                <div key={m.id} className="space-y-0.5">
                  <p className="flex justify-between gap-2">
                    <span>{EMAIL_KIND_LABEL[m.kind as EmailKind] ?? m.kind}</span>
                    <span className={st.className}>{st.label}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {m.sent_at ? when(m.sent_at) : when(m.created_at)}
                    {m.status === "skipped" && m.last_error && ` · ${SKIP_REASON[m.last_error] ?? m.last_error}`}
                    {m.status === "pending" && m.attempts > 0 && ` · ${m.attempts} оролдлого`}
                  </p>
                  {m.status !== "skipped" && m.status !== "sent" && m.last_error && <p className="font-mono text-xs break-all text-rose-700">{m.last_error}</p>}
                </div>
              );
            })}
            {emails.length === 0 && <p className="text-muted-foreground">Одоогоор имэйл илгээгээгүй.</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              {["paid", "processing", "shipped", "delivered", "partially_refunded"].includes(o.status) && (
                <ResendEmailButton orderId={o.id} kind="order_confirmation" label="Баталгаажуулалт дахин илгээх" />
              )}
              {o.status === "shipped" && <ResendEmailButton orderId={o.id} kind="order_shipped" label="Хүргэлтийн имэйл илгээх" />}
              {o.status === "delivered" && <ResendEmailButton orderId={o.id} kind="order_delivered" label="Хүргэгдсэн имэйл илгээх" />}
            </div>
          </section>

          <section className="space-y-2 rounded-2xl border bg-card p-5">
            <h2 className="font-medium">Төлбөр (QPay)</h2>
            {o.payments.map((p) => (
              <div key={p.id} className="space-y-0.5">
                <p className="flex justify-between">
                  <span>{PAYMENT_STATUS_LABEL[p.status] ?? p.status}</span>
                  <span className="tabular-nums">{formatMnt(p.amount_mnt)}</span>
                </p>
                <p className="font-mono text-xs break-all text-muted-foreground">{p.invoice_id ?? "—"}</p>
                {p.paid_at && <p className="text-xs text-muted-foreground">Төлсөн: {when(p.paid_at)}</p>}
                {p.error && <p className="font-mono text-xs text-rose-700">{p.error}</p>}
              </div>
            ))}
            {o.payments.length === 0 && <p className="text-muted-foreground">—</p>}
          </section>

          <section className="space-y-2 rounded-2xl border bg-card p-5" data-testid="admin-receipts">
            <h2 className="font-medium">eBarimt</h2>
            <p className="text-muted-foreground">
              {o.ebarimt_type === "business" ? `Байгууллага · ${o.ebarimt_reg_no}` : `Иргэн${o.ebarimt_consumer_no ? ` · ${o.ebarimt_consumer_no}` : ""}`}
            </p>
            {o.receipts.map((r) => (
              <div key={r.id} className="space-y-0.5">
                <p className="flex justify-between">
                  <span>{RECEIPT_STATUS_LABEL[r.status] ?? r.status}</span>
                  <span className="tabular-nums">{formatMnt(r.amount_mnt)}</span>
                </p>
                {r.ddtd && <p className="font-mono text-xs break-all text-muted-foreground">{r.ddtd}</p>}
                {r.error && <p className="font-mono text-xs text-rose-700">{r.error}</p>}
              </div>
            ))}
            {o.receipts.length === 0 && <p className="text-muted-foreground">Олгогдоогүй.</p>}
          </section>

          {o.refunds.length > 0 && (
            <section className="space-y-2 rounded-2xl border bg-card p-5" data-testid="admin-refunds">
              <h2 className="font-medium">Буцаалт</h2>
              {o.refunds.map((r) => (
                <div key={r.id} className="space-y-0.5">
                  <p className="flex justify-between">
                    <span className="font-mono text-xs">{r.bank_reference}</span>
                    <span className="tabular-nums text-rose-700">−{formatMnt(r.amount_mnt)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {r.reason} · {when(r.created_at)} · {r.admin_email ?? "Админ"}
                  </p>
                </div>
              ))}
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
