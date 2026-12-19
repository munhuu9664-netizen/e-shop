import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductEditor } from "@/components/admin/product-editor";
import { requireAdmin } from "@/lib/auth/session";
import { categoriesForAdmin, productForEdit } from "@/server/admin";

export const metadata: Metadata = { title: "Бараа засах" };

export default async function EditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/products/${encodeURIComponent(id)}`);
  const [product, categories] = await Promise.all([productForEdit(Number(id)), categoriesForAdmin()]);
  if (!product) notFound();
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <Link href="/admin/products" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Бараа
      </Link>
      <h1 className="text-4xl italic">{product.name}</h1>
      {/* key: a save that changes variant ids re-mounts the editor with fresh rows */}
      <ProductEditor key={product.variants.map((v) => v.id).join(",")} initial={product} categories={categories} />
    </main>
  );
}
