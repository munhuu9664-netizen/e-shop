import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

/** Preview deployments are never indexed; production hides private and transactional routes. */
export default function robots(): MetadataRoute.Robots {
  const site = siteUrl();
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/account", "/checkout", "/cart", "/wishlist", "/auth", "/api/", "/compare", "/search/visual"],
    },
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
