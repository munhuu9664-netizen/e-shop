import { HeartIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { getSessionUser, isAdmin } from "@/lib/auth/session";
import { POPULAR_SEARCHES } from "@/lib/flags";
import { getCategories, getSearchIndex } from "@/server/catalog";
import { CartButton } from "./cart-ui";
import { AccountMenu, MobileMenu, MobileSearch } from "./header-client";
import { Logo } from "./logo";
import { NAV_LINKS } from "./nav-links";
import { SearchBox } from "./search-box";

async function SessionAccountMenu() {
  const user = await getSessionUser();
  const admin = user ? await isAdmin(user.id) : false;
  return <AccountMenu user={user ? { name: user.name, email: user.email } : null} isAdmin={admin} />;
}

export async function SiteHeader() {
  const [index, categories] = await Promise.all([getSearchIndex(), getCategories()]);
  const cats = categories.map((c) => ({ slug: c.slug, name: c.name }));
  const search = { index, categories: cats, popular: POPULAR_SEARCHES };

  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md supports-backdrop-filter:bg-background/70">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <MobileMenu categories={cats} />
        <Logo className="shrink-0" />
        <nav className="hidden items-center gap-6 text-sm lg:flex" aria-label="Үндсэн цэс">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-muted-foreground transition-colors hover:text-foreground">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto hidden w-full max-w-xs md:block">
          <SearchBox {...search} />
        </div>
        <div className="ml-auto flex items-center md:ml-0">
          <MobileSearch {...search} />
          <Link href="/wishlist" className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Хадгалсан бараа">
            <HeartIcon />
          </Link>
          <Suspense
            fallback={
              <Button variant="ghost" size="icon" aria-label="Бүртгэл" disabled>
                <UserIcon />
              </Button>
            }
          >
            <SessionAccountMenu />
          </Suspense>
          <CartButton />
        </div>
      </div>
    </header>
  );
}
