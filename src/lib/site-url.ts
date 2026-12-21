/** Public origin without a trailing slash (links in emails, sitemap, JSON-LD). */
export const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
