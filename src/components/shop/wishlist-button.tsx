"use client";

import { HeartIcon } from "lucide-react";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useShopActions, useShopState } from "./shop-provider";

function Inner({ productId, compact }: { productId: number; compact?: boolean }) {
  const { wishlist } = useShopState();
  const { setWish } = useShopActions();
  const on = wishlist.includes(productId);
  const label = on ? "Хадгалснаас хасах" : "Хадгалах";
  const icon = <HeartIcon className={cn(on && "fill-caramel text-caramel")} />;
  return compact ? (
    <Button
      variant="secondary"
      size="icon"
      className="rounded-full bg-background/90 shadow-sm"
      aria-label={label}
      aria-pressed={on}
      onClick={() => setWish(productId, !on)}
    >
      {icon}
    </Button>
  ) : (
    <Button variant="outline" className="rounded-full" aria-pressed={on} onClick={() => setWish(productId, !on)}>
      {icon} {on ? "Хадгалсан" : "Хадгалах"}
    </Button>
  );
}

export function WishlistButton({ productId, compact = false }: { productId: number; compact?: boolean }) {
  return (
    <Suspense
      fallback={
        compact ? (
          <Button variant="secondary" size="icon" className="rounded-full bg-background/90" aria-label="Хадгалах" disabled>
            <HeartIcon />
          </Button>
        ) : (
          <Button variant="outline" className="rounded-full" disabled>
            <HeartIcon /> Хадгалах
          </Button>
        )
      }
    >
      <Inner productId={productId} compact={compact} />
    </Suspense>
  );
}
