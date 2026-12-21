import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductCard } from "@/components/shop/product-card";
import { ProductDetails } from "@/components/shop/product-details";
import { ProductReviews } from "@/components/shop/product-reviews";
import { ProductView } from "@/components/shop/product-view";
import type { CatalogProduct } from "@/lib/catalog-types";
import { SHOW_SAMPLE_CONTENT } from "@/lib/flags";
import { siteUrl } from "@/lib/site-url";
import { getActiveCatalog, getProductBySlug, getSimilarProducts } from "@/server/catalog";

export async function generateStaticParams() {
  const all = await getActiveCatalog();
  return all.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return {};
  const title = product.seoTitle || product.name;
  const description = product.seoDescription || product.description.slice(0, 155);
  return {
    title,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      type: "website",
      title,
      description,
      images: product.images.slice(0, 1).map((i) => ({ url: i.url, alt: i.alt || product.name })),
    },
  };
}

// `params` is read inside <Suspense>: slugs from generateStaticParams still prerender in full,
// but the generic /products/[slug] shell (regenerated after updateTag("products")) has no
// slug and must not await it at the top, or the revalidation fails and every product 500s.
export default function ProductPage({ params }: PageProps<"/products/[slug]">) {
  return (
    <Suspense fallback={<ProductSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

function ProductSkeleton() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6" aria-busy="true">
      <div className="grid animate-pulse gap-10 md:grid-cols-2">
        <div className="aspect-square rounded-2xl bg-muted" />
        <div className="space-y-4">
          <div className="h-10 w-2/3 rounded bg-muted" />
          <div className="h-6 w-1/3 rounded bg-muted" />
          <div className="h-32 rounded bg-muted" />
        </div>
      </div>
    </main>
  );
}

async function ProductContent({ params }: { params: PageProps<"/products/[slug]">["params"] }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();
  const similar = await getSimilarProducts(product);

  return (
    <main className="mx-auto w-full max-w-7xl space-y-20 px-4 py-8 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productJsonLd(product) }} />
      <div className="space-y-6">
        <nav aria-label="Замын мөр" className="text-xs text-muted-foreground">
          <Link href="/products" className="hover:text-foreground">
            Бүх бараа
          </Link>{" "}
          /{" "}
          <Link href={`/categories/${product.categorySlug}`} className="hover:text-foreground">
            {product.categoryName}
          </Link>
        </nav>
        <ProductView product={product}>
          <ProductDetails product={product} />
        </ProductView>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-muted" />}>
        <ProductReviews productId={product.id} />
      </Suspense>
      {similar.length > 0 && (
        <section className="space-y-8" aria-labelledby="similar-title">
          <h2 id="similar-title" className="text-3xl italic">
            Төстэй бараа
          </h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 md:grid-cols-4">
            {similar.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

/**
 * schema.org Product for search results. `<` is escaped so a product text can never close
 * the script tag. Ratings only in production: elsewhere they include sample reviews.
 */
function productJsonLd(p: CatalogProduct): string {
  const site = siteUrl();
  const abs = (u: string) => (u.startsWith("http") ? u : `${site}${u}`);
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.seoDescription || p.description.slice(0, 300),
    sku: p.variants[0]?.sku,
    brand: p.brand ? { "@type": "Brand", name: p.brand } : undefined,
    category: p.categoryName,
    image: p.images.slice(0, 4).map((i) => abs(i.url)),
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "MNT",
      lowPrice: p.minPriceMnt,
      highPrice: p.maxPriceMnt,
      offerCount: p.variants.length,
      availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: `${site}/products/${p.slug}`,
    },
    aggregateRating:
      !SHOW_SAMPLE_CONTENT && p.ratingCount > 0 ? { "@type": "AggregateRating", ratingValue: p.ratingAvg, reviewCount: p.ratingCount } : undefined,
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
