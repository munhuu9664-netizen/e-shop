// Serializable catalog shapes shared by server (cached) and client code.

export type CatalogVariant = {
  id: number;
  sku: string;
  color: string | null;
  size: string | null;
  priceMnt: number;
  compareAtMnt: number | null;
  stock: number;
  lowStockThreshold: number;
};

export type CatalogMedia = { type: "image" | "video"; url: string; alt: string };

export type CatalogProduct = {
  id: number;
  slug: string;
  name: string;
  description: string;
  highlights: string[];
  brand: string;
  tags: string[];
  specs: [string, string][];
  colors: { name: string; hex: string; image?: string }[];
  categoryId: number;
  categorySlug: string;
  categoryName: string;
  deliveryZone: "all" | "ulaanbaatar_only";
  position: number;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string; // ISO
  seoTitle: string | null;
  seoDescription: string | null;
  images: CatalogMedia[];
  video: CatalogMedia | null;
  variants: CatalogVariant[];
  // Derived
  minPriceMnt: number;
  maxPriceMnt: number;
  compareAtMnt: number | null; // compare-at of the cheapest variant, if any
  inStock: boolean;
  sizes: string[];
};

export type CatalogCategory = {
  id: number;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  position: number;
  productCount: number;
};

/** Minimal client-side search index (header combobox). */
export type SearchEntry = {
  slug: string;
  name: string;
  categoryName: string;
  categorySlug: string;
  priceMnt: number;
  image: string | null;
  terms: string; // normalised haystack
};

export type ReviewItem = {
  id: number;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  createdAt: string;
  isSample: boolean;
};

export type ReviewSummary = {
  average: number;
  count: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  items: ReviewItem[];
};
