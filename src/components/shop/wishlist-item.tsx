"use client";

import type { ReactNode } from "react";
import { useShopState } from "./shop-provider";
import { WishlistButton } from "./wishlist-button";

/** Hides a server-rendered card as soon as it is (optimistically) removed from the wishlist. */
export function WishlistItem({ productId, children }: { productId: number; children: ReactNode }) {
  const { wishlist } = useShopState();
  if (!wishlist.includes(productId)) return null;
  return (
    <div className="relative" data-testid="wishlist-item">
      {children}
      <div className="absolute top-3 right-3 z-10">
        <WishlistButton productId={productId} compact />
      </div>
    </div>
  );
}

export function WishlistEmptyWhenCleared({ ids, children }: { ids: number[]; children: ReactNode }) {
  const { wishlist } = useShopState();
  return ids.some((id) => wishlist.includes(id)) ? null : children;
}
