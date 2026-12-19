import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ProductEditor } from "@/components/admin/product-editor";
import { requireAdmin } from "@/lib/auth/session";
import { categoriesForAdmin } from "@/server/admin";

export const metadata: Metadata = { title: "Шинэ бараа" };

export default async function NewProductPage() {
  await requireAdmin("/admin/products/new");
  const categories = await categoriesForAdmin();
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <Link href="/admin/products" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Бараа
      </Link>
      <h1 className="text-4xl italic">Шинэ бараа</h1>
      <ProductEditor
        categories={categories}
        initial={{
          name: "",
          slug: "",
          description: "",
          highlights: [],
          categoryId: null,
          brand: "",
          tags: [],
          specs: [],
          colors: [],
          status: "draft",
          deliveryZone: "all",
          seoTitle: null,
          seoDescription: null,
          variants: [],
          media: [],
        }}
      />
    </main>
  );
}
