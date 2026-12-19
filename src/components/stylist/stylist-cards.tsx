"use client";

import { PackageIcon, PlusIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Price } from "@/components/shop/price";
import { useShopActions } from "@/components/shop/shop-provider";
import { formatMnt } from "@/lib/money";
import type { ChatOrder, ChatProduct } from "@/lib/stylist";

export function ChatProductCard({ product, onNavigate }: { product: ChatProduct; onNavigate?: () => void }) {
  const shop = useShopActions();
  const only = product.only;
  return (
    <li className="flex gap-3 rounded-2xl border bg-card p-2.5" data-testid="stylist-product">
      <Link href={`/products/${product.slug}`} onClick={onNavigate} className="relative aspect-4/5 w-16 shrink-0 overflow-hidden rounded-xl bg-secondary">
        {product.image && <Image src={product.image} alt="" fill sizes="64px" className="object-cover" />}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
        <div className="min-w-0">
          <p className="text-[11px] tracking-wide text-muted-foreground uppercase">{product.categoryName}</p>
          <Link href={`/products/${product.slug}`} onClick={onNavigate} className="line-clamp-2 text-sm leading-snug hover:underline">
            {product.name}
          </Link>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Price amount={only?.priceMnt ?? product.minPriceMnt} compareAt={only ? only.compareAtMnt : product.compareAtMnt} from={!only && product.inStock} className="text-xs" />
          {only ? (
            <Button
              size="sm"
              className="rounded-full"
              onClick={() => {
                shop.add({
                  variantId: only.variantId,
                  productId: product.id,
                  slug: product.slug,
                  name: product.name,
                  categorySlug: product.categorySlug,
                  color: only.color,
                  size: only.size,
                  sku: only.sku,
                  image: product.image,
                  priceMnt: only.priceMnt,
                  compareAtMnt: only.compareAtMnt,
                  stock: only.stock,
                  qty: 1,
                  deliveryZone: product.deliveryZone,
                });
                toast.success(`«${product.name}» сагсанд нэмэгдлээ.`);
              }}
            >
              <PlusIcon /> Нэмэх
            </Button>
          ) : product.inStock ? (
            <Link href={`/products/${product.slug}`} onClick={onNavigate} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")}>
              Сонголт
            </Link>
          ) : (
            <span className="text-xs text-muted-foreground">Дууссан</span>
          )}
        </div>
      </div>
    </li>
  );
}

export function ChatOrderCard({ order, onNavigate }: { order: ChatOrder; onNavigate?: () => void }) {
  const date = new Date(order.createdAt).toLocaleDateString("mn-MN", { year: "numeric", month: "2-digit", day: "2-digit" });
  return (
    <div className="flex gap-3 rounded-2xl border bg-card p-3" data-testid="stylist-order">
      <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-secondary">
        {order.firstItemImage ? <Image src={order.firstItemImage} alt="" fill sizes="56px" className="object-cover" /> : <PackageIcon className="size-5 text-muted-foreground" strokeWidth={1.5} />}
      </span>
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium tabular-nums">{order.number}</span>
          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">{order.statusLabel}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          {date} · {order.itemCount} бараа · <span className="tabular-nums">{formatMnt(order.totalMnt)}</span>
        </p>
        {(order.carrier || order.trackingNumber) && (
          <p className="text-xs text-muted-foreground">
            {order.carrier}
            {order.trackingNumber ? ` · ${order.trackingNumber}` : ""}
          </p>
        )}
        <Link href={`/account/orders/${order.id}`} onClick={onNavigate} className="inline-block text-xs underline underline-offset-4">
          Дэлгэрэнгүй
        </Link>
      </div>
    </div>
  );
}
