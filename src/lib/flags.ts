/**
 * Sample/fabricated content (testimonials, "4.9 average", AI review summaries, seed reviews)
 * is shown only outside production (decision E2). Server-only usage (VERCEL_ENV is not public).
 */
export const SHOW_SAMPLE_CONTENT = process.env.VERCEL_ENV !== "production";

/** Popular searches shown in the empty search box. */
export const POPULAR_SEARCHES = ["ноолуур", "ваар", "гэрэл", "бэлэг", "хучлага"] as const;
