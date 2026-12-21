import { ArrowLeftIcon, LifeBuoyIcon, MapPinIcon, PackageIcon } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderTimeline } from "@/components/account/order-timeline";
import { ReviewDialog } from "@/components/account/review-dialog";
import { ReceiptPanel } from "@/components/checkout/receipt-panel";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { db } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { SHIPPING_RATES_MNT, SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/constants";
import { formatMnt } from "@/lib/money";
import { ORDER_STATUS_LABEL, isPaidLike, receiptEligible } from "@/lib/order-status";
import { orderTimeline } from "@/server/account";
import { issuedReceipt } from "@/server/ebarimt";
import { getOrderForUser, orderNumber, parseOrderNumber, productSlugs } from "@/server/orders";
import { REVIEWABLE_STATUSES, reviewsByUser } from "@/server/reviews-core";

export const metadata: Metadata = { title: "Захиалга", robots: { index: false } };

const SHIPPING_LABEL: Record<keyof typeof SHIPPING_RATES_MNT, string> = {
  standard: "Энгийн (УБ, 1–3 хоног)",
  express: "Шуурхай (УБ, тэр өдөртөө)",
  rural: "Орон нутаг (3–7 хоног)",
};
const dateFmt = new Intl.DateTimeFormat("mn-MN", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ulaanbaatar" });

export default async function OrderPage({ params }: PageProps<"/account/orders/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/account/orders/${encodeURIComponent(id)}`);
  const orderId = parseOrderNumber(id);
  const order = orderId ? await getOrderForUser(orderId, user.id) : null;
  if (!order) notFound(); // same 404 for "missing" and "someone else's"

  const productIds = [...new Set(order.items.map((i) => i.productId).filter((x): x is number => x !== null))];
  const canReview = (REVIEWABLE_STATUSES as readonly string[]).includes(order.status);
  const [receipt, timeline, slugs, myReviews] = await Promise.all([
    issuedReceipt(order.id),
    isPaidLike(order.status) ? orderTimeline(order) : Promise.resolve(null),
    productSlugs(productIds),
    canReview ? reviewsByUser(db(), user.id, productIds) : Promise.resolve(new Map()),
  ]);
  const reviewShown = new Set<number>(); // one button per product, even with several variants
  const a = order.shippingAddress;

  return (
    <main className="space-y-8">
      <div className="space-y-3">
        <Link href="/account/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" /> Захиалгууд
        </Link>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 className="text-4xl italic">{orderNumber(order.id)}</h1>
            <p className="text-sm text-muted-foreground">{dateFmt.format(order.createdAt)}</p>
          </div>
          <span className="rounded-full border px-3 py-1 text-sm" data-testid="order-status" data-status={order.status}>
            {ORDER_STATUS_LABEL[order.status] ?? order.status}
          </span>
        </div>
      </div>

      {order.status === "pending" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5 text-sm">
          <span>Төлбөр хүлээгдэж байна. Бараа таны нэр дээр түр хадгалагдсан.</span>
          <Link href={`/checkout/pay/${order.id}`} className={cn(buttonVariants(), "rounded-full")}>
            Төлбөр үргэлжлүүлэх
          </Link>
        </div>
      )}
      {order.status === "cancelled" && (
        <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">Энэ захиалга цуцлагдсан.{order.cancelReason ? ` (${order.cancelReason})` : ""}</p>
      )}

      {timeline && (
        <section className="rounded-2xl border bg-card p-5 sm:p-6">
          <h2 className="sr-only">Захиалгын явц</h2>
          <OrderTimeline steps={timeline} />
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-xl">Бараа</h2>
        <ul className="divide-y rounded-2xl border bg-card">
          {order.items.map((it) => {
            const slug = it.productId ? slugs.get(it.productId) : undefined;
            const showReview = canReview && it.productId !== null && slug !== undefined && !reviewShown.has(it.productId);
            if (showReview) reviewShown.add(it.productId!);
            const opts = [it.options.color, it.options.size].filter(Boolean).join(" · ");
            return (
              <li key={it.id} className="flex flex-wrap items-center gap-4 px-4 py-4 sm:px-5" data-testid="order-item">
                <span className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
                  {it.imageUrl ? <Image src={it.imageUrl} alt="" fill sizes="64px" className="object-cover" /> : <PackageIcon className="size-5 text-muted-foreground" strokeWidth={1.5} />}
                </span>
                <span className="min-w-0 flex-1 space-y-0.5 text-sm">
                  {slug ? (
                    <Link href={`/products/${slug}`} className="font-medium hover:underline">
                      {it.name}
                    </Link>
                  ) : (
                    <span className="font-medium">{it.name}</span>
                  )}
                  <span className="block text-muted-foreground">
                    {opts && `${opts} · `}
                    {it.qty} × {formatMnt(it.unitPriceMnt)}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  {showReview && <ReviewDialog productId={it.productId!} productName={it.name} existing={myReviews.get(it.productId!) ?? null} />}
                  <span className="text-sm tabular-nums">{formatMnt(it.unitPriceMnt * it.qty)}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <dl className="ml-auto max-w-xs space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Барааны дүн</dt>
            <dd className="tabular-nums">{formatMnt(order.subtotalMnt)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Хүргэлт</dt>
            <dd className="tabular-nums">{order.shippingMnt ? formatMnt(order.shippingMnt) : "Үнэгүй"}</dd>
          </div>
          <div className="flex justify-between border-t pt-1 text-base">
            <dt>Нийт</dt>
            <dd className="tabular-nums" data-testid="order-total">
              {formatMnt(order.totalMnt)}
            </dd>
          </div>
          {order.refundedMnt > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <dt>Буцаасан</dt>
              <dd className="tabular-nums">−{formatMnt(order.refundedMnt)}</dd>
            </div>
          )}
        </dl>
        {!canReview && isPaidLike(order.status) && order.status !== "refunded" && (
          <p className="text-xs text-muted-foreground">Бараа хүргэгдсэний дараа сэтгэгдэл бичих боломжтой болно.</p>
        )}
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="space-y-3 rounded-2xl border bg-card p-5 text-sm sm:p-6">
          <h2 className="flex items-center gap-2 text-lg">
            <MapPinIcon className="size-5 text-caramel" strokeWidth={1.5} /> Хүргэлт
          </h2>
          <address className="space-y-0.5 not-italic">
            <span className="block font-medium">
              {a.name} · {a.phone}
            </span>
            <span className="block text-muted-foreground">{[a.province, a.district, a.khoroo].filter(Boolean).join(", ")}</span>
            <span className="block text-muted-foreground">{a.detail}</span>
          </address>
          <p className="text-muted-foreground">{SHIPPING_LABEL[order.shippingMethod]}</p>
          {order.carrier && order.trackingNumber && (
            <p>
              Тээвэрлэгч: {order.carrier} · <span className="font-mono">{order.trackingNumber}</span>
            </p>
          )}
        </section>
        <section className="space-y-3 rounded-2xl border bg-card p-5 text-sm sm:p-6" data-testid="order-help">
          <h2 className="flex items-center gap-2 text-lg">
            <LifeBuoyIcon className="size-5 text-caramel" strokeWidth={1.5} /> Тусламж
          </h2>
          <p className="text-muted-foreground">
            Асуух зүйл байвал захиалгын дугаар <span className="font-mono text-foreground">{orderNumber(order.id)}</span>-аа хэлж холбогдоно уу.
          </p>
          {(SUPPORT_EMAIL || SUPPORT_PHONE) && (
            <ul className="space-y-1">
              {SUPPORT_PHONE && (
                <li>
                  <a href={`tel:${SUPPORT_PHONE.replace(/\s+/g, "")}`} className="underline underline-offset-4">
                    {SUPPORT_PHONE}
                  </a>
                </li>
              )}
              {SUPPORT_EMAIL && (
                <li>
                  <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(orderNumber(order.id))}`} className="underline underline-offset-4">
                    {SUPPORT_EMAIL}
                  </a>
                </li>
              )}
            </ul>
          )}
          <Link href="/legal/shipping-returns" className="inline-block underline underline-offset-4">
            Хүргэлт ба буцаалтын нөхцөл
          </Link>
        </section>
      </div>

      <ReceiptPanel orderId={order.id} issued={receipt?.ddtd ? { ddtd: receipt.ddtd, business: receipt.business, amountMnt: receipt.amountMnt } : null} eligible={receiptEligible(order)} />
    </main>
  );
}
