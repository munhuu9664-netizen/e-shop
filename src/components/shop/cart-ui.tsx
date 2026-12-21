"use client";

import { MinusIcon, PlusIcon, ShoppingBagIcon, TruckIcon, XIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { MAX_LINE_QTY } from "@/lib/cart-limits";
import { FREE_SHIPPING_THRESHOLD_MNT } from "@/lib/constants";
import { formatMnt } from "@/lib/money";
import { cartCount, cartSubtotal, type CartLine } from "@/lib/shop-types";
import { cn } from "@/lib/utils";
import { Price } from "./price";
import { useShopActions, useShopState } from "./shop-provider";

/* ----------------------------- Header button ----------------------------- */

function CartCount() {
  const { lines } = useShopState();
  const n = cartCount(lines);
  return (
    <>
      <span className="sr-only" aria-live="polite">
        {n > 0 ? `Сагсанд ${n} бараа` : "Сагс хоосон"}
      </span>
      {n > 0 && (
        <span
          data-testid="cart-count"
          aria-hidden
          className="absolute -top-0.5 -right-0.5 grid min-w-4.5 place-items-center rounded-full bg-caramel px-1 text-[10px] leading-4.5 font-medium text-primary-foreground tabular-nums"
        >
          {n > 99 ? "99+" : n}
        </span>
      )}
    </>
  );
}

export function CartButton() {
  const { setDrawerOpen } = useShopActions();
  return (
    <Button variant="ghost" size="icon" className="relative" aria-label="Сагс" onClick={() => setDrawerOpen(true)}>
      <ShoppingBagIcon />
      <Suspense fallback={null}>
        <CartCount />
      </Suspense>
    </Button>
  );
}

/* ------------------------------- Shared bits ------------------------------ */

export function FreeShippingProgress({ subtotal }: { subtotal: number }) {
  const left = Math.max(0, FREE_SHIPPING_THRESHOLD_MNT - subtotal);
  const pct = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD_MNT) * 100));
  return (
    <div className="space-y-2 rounded-2xl bg-secondary/60 p-4">
      <p className="flex items-center gap-2 text-sm">
        <TruckIcon className="size-4 text-caramel" />
        {left > 0 ? (
          <span>
            Үнэгүй хүргэлт хүртэл <strong className="font-medium">{formatMnt(left)}</strong> дутуу
          </span>
        ) : (
          <span>Улаанбаатарт энгийн хүргэлт үнэгүй.</span>
        )}
      </p>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-label="Үнэгүй хүргэлтийн явц"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="h-full rounded-full bg-caramel transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function QtyStepper({ line }: { line: CartLine }) {
  const { setQty } = useShopActions();
  const max = Math.min(MAX_LINE_QTY, line.stock);
  return (
    <div className="flex items-center rounded-full border" role="group" aria-label={`${line.name} — тоо ширхэг`}>
      <Button variant="ghost" size="icon-sm" className="rounded-full" aria-label="Хасах" onClick={() => setQty(line.variantId, line.qty - 1)}>
        <MinusIcon />
      </Button>
      <span className="w-7 text-center text-sm tabular-nums">{line.qty}</span>
      <Button
        variant="ghost"
        size="icon-sm"
        className="rounded-full"
        aria-label="Нэмэх"
        disabled={line.qty >= max}
        onClick={() => setQty(line.variantId, line.qty + 1)}
      >
        <PlusIcon />
      </Button>
    </div>
  );
}

export function CartLineItem({ line, onNavigate, large = false }: { line: CartLine; onNavigate?: () => void; large?: boolean }) {
  const { setQty } = useShopActions();
  const variant = [line.color, line.size].filter(Boolean).join(" · ");
  const short = line.stock < line.qty;
  return (
    <li className="flex gap-4 py-4" data-testid="cart-line">
      <Link
        href={`/products/${line.slug}`}
        onClick={onNavigate}
        className={cn("relative shrink-0 overflow-hidden rounded-xl bg-secondary", large ? "h-32 w-26" : "h-24 w-20")}
      >
        {line.image && <Image src={line.image} alt="" fill sizes="104px" className="object-cover" />}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <Link href={`/products/${line.slug}`} onClick={onNavigate} className="truncate text-sm font-medium hover:underline">
            {line.name}
          </Link>
          <Button variant="ghost" size="icon-xs" aria-label={`${line.name} хасах`} onClick={() => setQty(line.variantId, 0)}>
            <XIcon />
          </Button>
        </div>
        {variant && <p className="text-xs text-muted-foreground">{variant}</p>}
        {line.deliveryZone === "ulaanbaatar_only" && <p className="text-xs text-caramel">Зөвхөн Улаанбаатарт хүргэнэ</p>}
        {short && <p className="text-xs text-destructive">Нөөцөд {line.stock} ширхэг үлдсэн</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <QtyStepper line={line} />
          <Price amount={line.priceMnt * line.qty} compareAt={line.compareAtMnt ? line.compareAtMnt * line.qty : null} className="text-sm" />
        </div>
      </div>
    </li>
  );
}

export function EmptyCart({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 py-12 text-center">
      <ShoppingBagIcon className="size-10 text-muted-foreground" strokeWidth={1.25} />
      <div className="space-y-1">
        <p className="font-heading text-2xl italic">Сагс хоосон байна</p>
        <p className="text-sm text-muted-foreground">Таалагдсан зүйлээ сагсандаа нэмээрэй.</p>
      </div>
      <Link href="/products" onClick={onNavigate} className={cn(buttonVariants(), "rounded-full")}>
        Дэлгүүр хэсэх
      </Link>
    </div>
  );
}

/* --------------------------------- Drawer --------------------------------- */

export function CartUnavailable() {
  return (
    <p role="alert" className="p-6 text-sm text-destructive">
      Сагсыг ачаалж чадсангүй. Хуудсаа дахин ачаална уу.
    </p>
  );
}

function DrawerBody({ close }: { close: () => void }) {
  const { lines, unavailable } = useShopState();
  const subtotal = cartSubtotal(lines);
  if (unavailable) return <CartUnavailable />;
  if (lines.length === 0) return <EmptyCart onNavigate={close} />;
  return (
    <>
      <div className="px-4 pt-4">
        <FreeShippingProgress subtotal={subtotal} />
      </div>
      <ul className="flex-1 divide-y overflow-y-auto px-4" aria-label="Сагсан дахь бараа">
        {lines.map((l) => (
          <CartLineItem key={l.variantId} line={l} onNavigate={close} />
        ))}
      </ul>
      <SheetFooter className="border-t">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Дүн</span>
          <span className="text-lg tabular-nums">{formatMnt(subtotal)}</span>
        </div>
        <p className="text-xs text-muted-foreground">Хүргэлтийн төлбөрийг дараагийн алхамд тооцно. Үнэд НӨАТ орсон.</p>
        <Link href="/checkout" onClick={close} className={cn(buttonVariants(), "h-11 rounded-full")}>
          Захиалах
        </Link>
        <Link href="/cart" onClick={close} className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
          Сагс харах
        </Link>
      </SheetFooter>
    </>
  );
}

export function CartDrawer() {
  const { drawerOpen, setDrawerOpen } = useShopActions();
  const close = () => setDrawerOpen(false);
  return (
    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle className="font-heading text-2xl italic">Таны сагс</SheetTitle>
          <SheetDescription className="sr-only">Сагсан дахь бараа ба дүн</SheetDescription>
        </SheetHeader>
        <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Ачаалж байна…</p>}>
          <DrawerBody close={close} />
        </Suspense>
      </SheetContent>
    </Sheet>
  );
}
