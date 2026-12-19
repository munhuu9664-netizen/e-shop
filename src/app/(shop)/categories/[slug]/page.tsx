import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListingSkeleton, ProductListing } from "@/components/shop/product-listing";
import { getCategories } from "@/server/catalog";

export async function generateStaticParams() {
  const cats = await getCategories();
  return cats.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const cat = (await getCategories()).find((c) => c.slug === slug);
  if (!cat) return {};
  return {
    title: cat.name,
    description: cat.description,
    alternates: { canonical: `/categories/${cat.slug}` },
    openGraph: { title: cat.name, description: cat.description, images: cat.imageUrl ? [cat.imageUrl] : undefined },
  };
}

// `params` is read inside <Suspense> (see products/[slug]/page.tsx): the generic shell is
// regenerated after updateTag("products") and must not await a slug it does not have.
export default function CategoryPage(props: PageProps<"/categories/[slug]">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-10 sm:px-6" aria-busy="true">
          <div className="h-12 w-1/3 animate-pulse rounded bg-muted" />
          <ListingSkeleton />
        </main>
      }
    >
      <CategoryContent {...props} />
    </Suspense>
  );
}

async function CategoryContent({ params, searchParams }: PageProps<"/categories/[slug]">) {
  const { slug } = await params;
  const cat = (await getCategories()).find((c) => c.slug === slug);
  if (!cat) notFound();
  return (
    <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <header className="space-y-2">
        <h1 className="text-4xl italic md:text-5xl">{cat.name}</h1>
        <p className="max-w-xl text-muted-foreground">{cat.description}</p>
      </header>
      <Suspense fallback={<ListingSkeleton />}>
        <ProductListing basePath={`/categories/${cat.slug}`} fixedCategory={cat.slug} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
