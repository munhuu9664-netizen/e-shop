import { CircleCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ReceiptPanel } from "@/components/checkout/receipt-panel";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { formatMnt } from "@/lib/money";
import { isPaidLike, receiptEligible } from "@/lib/order-status";
import { issuedReceipt } from "@/server/ebarimt";
import { getOrderForUser, orderNumber, parseOrderNumber } from "@/server/orders";

export const metadata: Metadata = { title: "Захиалга баталгаажлаа", robots: { index: false } };

/** Trusts only the DB (set by markPaid after a Verify.MN GET), never the URL. */
async function Success({ searchParams }: { searchParams: PageProps<"/checkout/success">["searchParams"] }) {
  const raw = (await searchParams).order;
  const user = await requireUser(`/checkout/success?order=${typeof raw === "string" ? raw : ""}`);
  const id = typeof raw === "string" ? parseOrderNumber(raw) : null;
  const order = id ? await getOrderForUser(id, user.id) : null;
  if (!order) notFound();
  if (order.status === "pending") redirect(`/checkout/pay/${order.id}`);
  if (!isPaidLike(order.status)) redirect(`/checkout/cancel?order=${order.id}`);
  const receipt = await issuedReceipt(order.id);

  return (
    <div className="space-y-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <CircleCheckIcon className="size-12 text-caramel" strokeWidth={1.25} />
        <h1 className="text-4xl italic md:text-5xl">Баярлалаа!</h1>
        <p className="text-muted-foreground">
          <span className="font-mono text-foreground">{orderNumber(order.id)}</span> захиалгын төлбөр төлөгдлөө.
        </p>
      </div>
      <div className="space-y-3 rounded-2xl border bg-card p-6 text-sm">
        <ul className="divide-y">
          {order.items.map((it) => (
            <li key={it.id} className="flex justify-between gap-4 py-2">
              <span>
                {it.name} <span className="text-muted-foreground">× {it.qty}</span>
              </span>
              <span className="tabular-nums">{formatMnt(it.unitPriceMnt * it.qty)}</span>
            </li>
          ))}
        </ul>
        <div className="flex justify-between border-t pt-3 text-base">
          <span>Нийт</span>
          <span className="tabular-nums">{formatMnt(order.totalMnt)}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Хүргэлт: {order.shippingAddress.province}, {order.shippingAddress.district}. Захиалгын явцыг бүртгэлээсээ харна.
        </p>
      </div>
      <ReceiptPanel orderId={order.id} issued={receipt?.ddtd ? { ddtd: receipt.ddtd, business: receipt.business, amountMnt: receipt.amountMnt } : null} eligible={receiptEligible(order)} />
      <div className="flex flex-wrap justify-center gap-3">
        <Link href={`/account/orders/${order.id}`} className={cn(buttonVariants(), "rounded-full")}>
          Захиалга харах
        </Link>
        <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
          Дэлгүүр үргэлжлүүлэх
        </Link>
      </div>
    </div>
  );
}

export default function SuccessPage({ searchParams }: PageProps<"/checkout/success">) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
        <Success searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
