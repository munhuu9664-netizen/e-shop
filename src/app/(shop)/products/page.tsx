import type { Metadata } from "next";
import { Suspense } from "react";
import { ListingSkeleton, ProductListing } from "@/components/shop/product-listing";

export const metadata: Metadata = {
  title: "Бүх бараа",
  description: "Тавилга, гэрэлтүүлэг, керамик, нэхмэл эдлэл, ноосон хувцас, аксессуар.",
};

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <header className="space-y-2">
        <h1 className="text-4xl italic md:text-5xl">Бүх бараа</h1>
        <p className="text-muted-foreground">Удаан эдэлгээтэй, байгалийн материалтай эд зүйлс.</p>
      </header>
      <Suspense fallback={<ListingSkeleton />}>
        <ProductListing basePath="/products" searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
