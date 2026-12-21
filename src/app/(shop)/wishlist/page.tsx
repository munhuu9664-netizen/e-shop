import { HeartIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductCard } from "@/components/shop/product-card";
import { WishlistEmptyWhenCleared, WishlistItem } from "@/components/shop/wishlist-item";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { getShopState } from "@/server/cart";
import { getActiveCatalog } from "@/server/catalog";

export const metadata: Metadata = { title: "Хадгалсан бараа", robots: { index: false } };

function Empty() {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <HeartIcon className="size-10 text-muted-foreground" strokeWidth={1.25} />
      <p className="font-heading text-2xl italic">Хадгалсан бараа алга</p>
      <p className="text-sm text-muted-foreground">Барааны хуудсан дээрх «Хадгалах» товчийг дарж энд цуглуулаарай.</p>
      <Link href="/products" className={cn(buttonVariants(), "rounded-full")}>
        Дэлгүүр хэсэх
      </Link>
    </div>
  );
}

async function WishlistGrid() {
  await requireUser("/wishlist");
  const [state, catalog] = await Promise.all([getShopState(), getActiveCatalog()]);
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const products = state.wishlist.map((id) => byId.get(id)).filter((p) => p !== undefined);
  if (products.length === 0) return <Empty />;
  return (
    <>
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
        {products.map((p) => (
          <WishlistItem key={p.id} productId={p.id}>
            <ProductCard product={p} />
          </WishlistItem>
        ))}
      </div>
      <WishlistEmptyWhenCleared ids={products.map((p) => p.id)}>
        <Empty />
      </WishlistEmptyWhenCleared>
    </>
  );
}

export default function WishlistPage() {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <h1 className="text-4xl italic md:text-5xl">Хадгалсан бараа</h1>
      <Suspense
        fallback={
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="aspect-4/5 rounded-2xl" />
            ))}
          </div>
        }
      >
        <WishlistGrid />
      </Suspense>
    </main>
  );
}
