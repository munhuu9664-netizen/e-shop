// Per-visitor state (cart + wishlist) shared by server actions and client components.

export type CartLine = {
  variantId: number;
  productId: number;
  slug: string;
  name: string;
  categorySlug: string;
  color: string | null;
  size: string | null;
  sku: string;
  image: string | null;
  priceMnt: number;
  compareAtMnt: number | null;
  stock: number;
  qty: number;
  deliveryZone: "all" | "ulaanbaatar_only";
};

export type ShopState = {
  signedIn: boolean;
  lines: CartLine[];
  wishlist: number[]; // product ids
  /** The state could not be loaded (DB error); the UI says so instead of crashing. */
  unavailable?: boolean;
};

export type ActionResult = { ok: true; state: ShopState; message?: string } | { ok: false; error: string; needsAuth?: boolean };

export const cartCount = (lines: CartLine[]) => lines.reduce((n, l) => n + l.qty, 0);
export const cartSubtotal = (lines: CartLine[]) => lines.reduce((n, l) => n + l.qty * l.priceMnt, 0);
