import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { isPaidLike } from "@/lib/order-status";
import { getOrderForUser, orderNumber, parseOrderNumber } from "@/server/orders";

export const metadata: Metadata = { title: "Захиалга цуцлагдлаа", robots: { index: false } };

const REASONS: Record<string, string> = {
  customer_cancelled: "Та захиалгаа цуцалсан.",
  hold_expired: "Төлбөр 30 минутын дотор орж ирээгүй тул бараа нөөцөд буцлаа.",
  payment_create_failed: "Төлбөрийн нэхэмжлэх үүсгэж чадаагүй.",
  replaced_by_new_checkout: "Шинэ захиалга үүсгэсэн тул өмнөхийг цуцалсан.",
};

async function Cancelled({ searchParams }: { searchParams: PageProps<"/checkout/cancel">["searchParams"] }) {
  const raw = (await searchParams).order;
  const user = await requireUser("/account");
  const id = typeof raw === "string" ? parseOrderNumber(raw) : null;
  const order = id ? await getOrderForUser(id, user.id) : null;
  if (!order) notFound();
  if (order.status === "pending") redirect(`/checkout/pay/${order.id}`);
  if (isPaidLike(order.status)) redirect(`/checkout/success?order=${order.id}`);
  return (
    <div className="space-y-6 text-center">
      <h1 className="text-4xl italic md:text-5xl">Захиалга цуцлагдлаа</h1>
      <p className="text-muted-foreground">
        <span className="font-mono text-foreground">{orderNumber(order.id)}</span>. {REASONS[order.cancelReason ?? ""] ?? ""}
      </p>
      <p className="text-sm text-muted-foreground">
        Хэрэв та аль хэдийн төлсөн бол санаа зовох хэрэггүй: нэхэмжлэх 24 цагийн турш хянагдаж, төлбөр орвол захиалгыг сэргээх эсвэл мөнгийг буцаана.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/cart" className={cn(buttonVariants(), "rounded-full")}>
          Сагс руу буцах
        </Link>
        <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
          Дэлгүүр хэсэх
        </Link>
      </div>
    </div>
  );
}

export default function CancelPage({ searchParams }: PageProps<"/checkout/cancel">) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6">
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
        <Cancelled searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
