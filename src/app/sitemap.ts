import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";
import { getActiveCatalog, getCategories } from "@/server/catalog";

// Public, indexable pages only (account, checkout, admin, auth stay out; robots.ts blocks them).
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = siteUrl();
  const [products, categories] = await Promise.all([getActiveCatalog(), getCategories()]);
  return [
    { url: `${site}/`, changeFrequency: "daily", priority: 1 },
    { url: `${site}/products`, changeFrequency: "daily", priority: 0.9 },
    ...categories.map((c) => ({ url: `${site}/categories/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...products.map((p) => ({
      url: `${site}/products/${p.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
      images: p.images.slice(0, 1).map((i) => (i.url.startsWith("http") ? i.url : `${site}${i.url}`)),
    })),
    ...["terms", "privacy", "shipping-returns"].map((s) => ({ url: `${site}/legal/${s}`, changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
