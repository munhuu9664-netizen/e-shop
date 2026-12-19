import type { Metadata } from "next";
import { Suspense } from "react";
import { CartPageBody } from "@/components/shop/cart-page";
import { ProductCard } from "@/components/shop/product-card";
import { Skeleton } from "@/components/ui/skeleton";
import { getShopState } from "@/server/cart";
import { getActiveCatalog } from "@/server/catalog";

export const metadata: Metadata = { title: "Сагс", robots: { index: false } };

/** Other in-stock pieces, preferring categories not already in the bag. */
async function CompleteTheLook() {
  const [state, catalog] = await Promise.all([getShopState(), getActiveCatalog()]);
  if (state.lines.length === 0) return null;
  const inCart = new Set(state.lines.map((l) => l.productId));
  const cats = new Set(state.lines.map((l) => l.categorySlug));
  const picks = catalog
    .filter((p) => !inCart.has(p.id) && p.inStock)
    .sort((a, b) => Number(cats.has(a.categorySlug)) - Number(cats.has(b.categorySlug)) || a.position - b.position)
    .slice(0, 4);
  if (picks.length === 0) return null;
  return (
    <section className="space-y-6" aria-labelledby="ctl-title">
      <h2 id="ctl-title" className="text-3xl italic">
        Иж бүрдлээ гүйцээ
      </h2>
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">
        {picks.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </section>
  );
}

export default function CartPage() {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-16 px-4 py-10 sm:px-6">
      <div className="space-y-8">
        <h1 className="text-4xl italic md:text-5xl">Сагс</h1>
        <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
          <CartPageBody />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <CompleteTheLook />
      </Suspense>
    </main>
  );
}
