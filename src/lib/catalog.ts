/**
 * Pure listing logic (no server imports): URL <-> state, filtering, sorting, paging.
 * All listing state lives in the URL (prompt §7).
 */
import type { CatalogProduct } from "./catalog-types";

export const PAGE_SIZE = 9;

export const SORTS = {
  featured: "Онцлох",
  newest: "Шинэ",
  "price-asc": "Үнэ: багаас их",
  "price-desc": "Үнэ: ихээс бага",
  rating: "Үнэлгээ өндөр",
} as const;
export type SortKey = keyof typeof SORTS;

export const RATING_OPTIONS = [4.8, 4.5] as const;

export const PRICE_PRESETS = [
  { label: "100,000₮ хүртэл", min: null, max: 100_000 },
  { label: "100,000 – 300,000₮", min: 100_000, max: 300_000 },
  { label: "300,000 – 1,000,000₮", min: 300_000, max: 1_000_000 },
  { label: "1,000,000₮-өөс дээш", min: 1_000_000, max: null },
] as const;

export type ListingState = {
  q: string;
  category: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  colors: string[];
  sizes: string[];
  rating: number | null;
  inStock: boolean;
  sort: SortKey;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const list = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v : v ? [v] : [])
    .flatMap((s) => s.split(","))
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
const money = (v: string | string[] | undefined) => {
  const n = Number(first(v));
  return Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000 ? n : null;
};

export function parseListingParams(params: RawParams, fixedCategory: string | null = null): ListingState {
  const sort = first(params.sort);
  const rating = Number(first(params.rating));
  const page = Number(first(params.page));
  return {
    q: (first(params.q) ?? "").trim().slice(0, 100),
    category: fixedCategory ?? (first(params.category) || null),
    minPrice: money(params.minPrice),
    maxPrice: money(params.maxPrice),
    colors: list(params.color),
    sizes: list(params.size),
    rating: (RATING_OPTIONS as readonly number[]).includes(rating) ? rating : null,
    inStock: first(params.inStock) === "1",
    sort: sort && sort in SORTS ? (sort as SortKey) : "featured",
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

/** Builds a listing URL; `patch` overrides fields. Filter changes reset paging. */
export function listingHref(basePath: string, state: ListingState, patch: Partial<ListingState> = {}, fixedCategory: string | null = null): string {
  const s = { ...state, ...patch };
  if (!("page" in patch)) s.page = 1;
  const p = new URLSearchParams();
  if (s.q) p.set("q", s.q);
  if (s.category && s.category !== fixedCategory) p.set("category", s.category);
  if (s.minPrice != null) p.set("minPrice", String(s.minPrice));
  if (s.maxPrice != null) p.set("maxPrice", String(s.maxPrice));
  if (s.colors.length) p.set("color", s.colors.join(","));
  if (s.sizes.length) p.set("size", s.sizes.join(","));
  if (s.rating != null) p.set("rating", String(s.rating));
  if (s.inStock) p.set("inStock", "1");
  if (s.sort !== "featured") p.set("sort", s.sort);
  if (s.page > 1) p.set("page", String(s.page));
  const qs = p.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

/** Normalises text for matching (lowercase, NFC, collapsed spaces). */
export const normalize = (s: string) => s.normalize("NFC").toLocaleLowerCase("mn").replace(/\s+/g, " ").trim();

export function applyListing(products: CatalogProduct[], s: ListingState, searchIds: number[] | null) {
  const matchIds = searchIds ? new Set(searchIds) : null;
  let items = products.filter((p) => {
    if (matchIds && !matchIds.has(p.id)) return false;
    if (s.category && p.categorySlug !== s.category) return false;
    if (s.minPrice != null && p.maxPriceMnt < s.minPrice) return false;
    if (s.maxPrice != null && p.minPriceMnt > s.maxPrice) return false;
    if (s.colors.length && !p.colors.some((c) => s.colors.includes(c.name))) return false;
    if (s.sizes.length && !p.variants.some((v) => v.size && s.sizes.includes(v.size) && (!s.inStock || v.stock > 0))) return false;
    if (s.rating != null && p.ratingAvg < s.rating) return false;
    if (s.inStock && !p.inStock) return false;
    return true;
  });

  const bySearchRank = matchIds && searchIds ? new Map(searchIds.map((id, i) => [id, i])) : null;
  const cmp: Record<SortKey, (a: CatalogProduct, b: CatalogProduct) => number> = {
    featured: (a, b) => (bySearchRank ? bySearchRank.get(a.id)! - bySearchRank.get(b.id)! : a.position - b.position),
    newest: (a, b) => b.createdAt.localeCompare(a.createdAt) || a.position - b.position,
    "price-asc": (a, b) => a.minPriceMnt - b.minPriceMnt || a.position - b.position,
    "price-desc": (a, b) => b.minPriceMnt - a.minPriceMnt || a.position - b.position,
    rating: (a, b) => b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount || a.position - b.position,
  };
  items = [...items].sort(cmp[s.sort]);

  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(s.page, pageCount);
  return { items: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total, page, pageCount };
}

/** Facet values present in a product set. */
export function facets(products: CatalogProduct[]) {
  const colors = new Map<string, string>();
  const sizes = new Set<string>();
  for (const p of products) {
    for (const c of p.colors) colors.set(c.name, c.hex);
    for (const v of p.variants) if (v.size) sizes.add(v.size);
  }
  const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "XXL"];
  return {
    colors: [...colors].map(([name, hex]) => ({ name, hex })),
    sizes: [...sizes].sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b)),
  };
}
