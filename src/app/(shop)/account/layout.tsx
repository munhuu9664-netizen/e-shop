import { Suspense } from "react";
import { AccountNav } from "@/components/account/account-nav";

// Static shell only: every account page calls requireUser() itself (a layout does not
// re-run on client navigation, so it cannot be the guard). proxy.ts redirects visitors.
export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return (
    // grid-cols-1 = minmax(0, 1fr): without it the nav's pill row sizes the column and widens the page on phones.
    <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:py-12">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <Suspense>
          <AccountNav />
        </Suspense>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
