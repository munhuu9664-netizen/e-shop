import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PayView } from "@/components/checkout/pay-view";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { QPAY_PAYEE_DISPLAY_NAME } from "@/lib/constants";
import { isPaidLike } from "@/lib/order-status";
import { getOrderForUser, latestPayment, orderNumber, parseOrderNumber } from "@/server/orders";
import { verifyMode } from "@/server/payments";

export const metadata: Metadata = { title: "Төлбөр", robots: { index: false } };

async function Pay({ params }: { params: PageProps<"/checkout/pay/[orderId]">["params"] }) {
  const raw = (await params).orderId;
  const user = await requireUser(`/checkout/pay/${raw}`);
  const id = parseOrderNumber(raw);
  const order = id ? await getOrderForUser(id, user.id) : null;
  if (!order) notFound();
  if (isPaidLike(order.status)) redirect(`/checkout/success?order=${order.id}`);
  if (order.status === "cancelled") redirect(`/checkout/cancel?order=${order.id}`);

  const payment = await latestPayment(order.id);
  if (!payment || payment.status !== "open") {
    return (
      <div className="space-y-4 rounded-2xl border bg-card p-6">
        <p>Төлбөрийн нэхэмжлэх бэлэн биш байна. Түр хүлээгээд хуудсаа дахин ачаална уу.</p>
        <Link href="/cart" className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
          Сагс руу буцах
        </Link>
      </div>
    );
  }
  return (
    <PayView
      orderId={order.id}
      orderNo={orderNumber(order.id)}
      amountMnt={payment.amountMnt}
      payee={QPAY_PAYEE_DISPLAY_NAME}
      qrImage={payment.qrImage}
      urls={payment.urls ?? []}
      holdExpiresAt={order.holdExpiresAt?.toISOString() ?? null}
      mock={verifyMode() === "mock"}
    />
  );
}

export default function PayPage({ params }: PageProps<"/checkout/pay/[orderId]">) {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-8 px-4 py-10 sm:px-6">
      <h1 className="text-4xl italic md:text-5xl">QPay-ээр төлөх</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
        <Pay params={params} />
      </Suspense>
    </main>
  );
}
