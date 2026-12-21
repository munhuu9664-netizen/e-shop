import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { getShopState } from "@/server/cart";
import { lastAddressFor } from "@/server/orders";

export const metadata: Metadata = { title: "Захиалах", robots: { index: false } };

async function Checkout() {
  const user = await requireUser("/checkout");
  const [state, lastAddress] = await Promise.all([getShopState(), lastAddressFor(user.id)]);
  if (state.lines.length === 0) {
    return (
      <div className="space-y-4 py-10 text-center">
        <p className="font-heading text-2xl italic">Сагс хоосон байна</p>
        <Link href="/products" className={cn(buttonVariants(), "rounded-full")}>
          Дэлгүүр хэсэх
        </Link>
      </div>
    );
  }
  return <CheckoutForm lines={state.lines} email={user.email} lastAddress={lastAddress} />;
}

export default function CheckoutPage() {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <h1 className="text-4xl italic md:text-5xl">Захиалах</h1>
      <Suspense fallback={<Skeleton className="h-[32rem] w-full rounded-2xl" />}>
        <Checkout />
      </Suspense>
    </main>
  );
}
