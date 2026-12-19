import { Suspense } from "react";
import { CartDrawer } from "@/components/shop/cart-ui";
import { CompareTray } from "@/components/shop/compare-tray";
import { ShopProvider } from "@/components/shop/shop-provider";
import { SiteFooter } from "@/components/shop/site-footer";
import { SiteHeader } from "@/components/shop/site-header";
import { StylistProvider, StylistUrlOpener } from "@/components/stylist/stylist-provider";
import { getShopState } from "@/server/cart";

export default function ShopLayout({ children }: LayoutProps<"/">) {
  // Not awaited: client components read it with `use` inside their own Suspense
  // boundaries, so the static shell of every page is still prerendered.
  const statePromise = getShopState();
  return (
    <ShopProvider statePromise={statePromise}>
      <StylistProvider>
        <SiteHeader />
        <div className="flex flex-1 flex-col">{children}</div>
        <SiteFooter />
        <CartDrawer />
        <Suspense fallback={null}>
          <CompareTray />
        </Suspense>
        <Suspense fallback={null}>
          <StylistUrlOpener />
        </Suspense>
      </StylistProvider>
    </ShopProvider>
  );
}
