"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SHIPPING_RATES_MNT } from "@/lib/constants";
import { formatMnt } from "@/lib/money";
import { cartSubtotal } from "@/lib/shop-types";
import { CartLineItem, CartUnavailable, EmptyCart, FreeShippingProgress } from "./cart-ui";
import { useShopState } from "./shop-provider";

export function CartPageBody() {
  const { lines, unavailable } = useShopState();
  const subtotal = cartSubtotal(lines);
  if (unavailable) return <CartUnavailable />;
  if (lines.length === 0) return <EmptyCart />;
  const ubOnly = lines.some((l) => l.deliveryZone === "ulaanbaatar_only");
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      <ul className="divide-y border-y" aria-label="Сагсан дахь бараа">
        {lines.map((l) => (
          <CartLineItem key={l.variantId} line={l} large />
        ))}
      </ul>
      <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start" aria-label="Захиалгын дүн">
        <FreeShippingProgress subtotal={subtotal} />
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Барааны дүн</dt>
            <dd className="tabular-nums">{formatMnt(subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Хүргэлт</dt>
            <dd className="text-right text-muted-foreground">
              Дараагийн алхамд
              <br />
              <span className="text-xs">УБ {formatMnt(SHIPPING_RATES_MNT.standard)}-с</span>
            </dd>
          </div>
        </dl>
        {ubOnly && <p className="rounded-xl bg-secondary/60 p-3 text-xs">Таны сагсанд зөвхөн Улаанбаатарт хүргэгдэх том бараа байна.</p>}
        <Link href="/checkout" className={cn(buttonVariants(), "h-11 w-full rounded-full")}>
          Захиалах
        </Link>
        <p className="text-center text-xs text-muted-foreground">Үнэд НӨАТ орсон. Төлбөрийг QPay-ээр хүлээн авна.</p>
      </aside>
    </div>
  );
}
