"use client";

import { LayoutDashboardIcon, LogOutIcon, MenuIcon, PackageIcon, SearchIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { authClient } from "@/lib/auth/client";
import type { SearchEntry } from "@/lib/catalog-types";
import { NAV_LINKS } from "./nav-links";
import { SearchBox } from "./search-box";

type SearchProps = { index: SearchEntry[]; categories: { slug: string; name: string }[]; popular: readonly string[] };

export function MobileMenu({ categories }: { categories: { slug: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Цэс нээх" />}>
        <MenuIcon />
      </SheetTrigger>
      <SheetContent side="left" className="w-80 p-6">
        <SheetHeader className="p-0">
          <SheetTitle className="font-heading text-2xl italic">Цэс</SheetTitle>
        </SheetHeader>
        <nav className="flex flex-col gap-1 text-base" aria-label="Үндсэн цэс">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 hover:bg-muted">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="space-y-1">
          <p className="px-3 text-xs text-muted-foreground">Ангилал</p>
          {categories.map((c) => (
            <Link key={c.slug} href={`/categories/${c.slug}`} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm hover:bg-muted">
              {c.name}
            </Link>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function MobileSearch(props: SearchProps) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="ghost" size="icon" className="md:hidden" aria-label="Хайх" />}>
        <SearchIcon />
      </SheetTrigger>
      <SheetContent side="top" className="p-4 pt-12">
        <SheetHeader className="sr-only">
          <SheetTitle>Хайх</SheetTitle>
        </SheetHeader>
        <SearchBox {...props} autoFocus onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

export function AccountMenu({ user, isAdmin }: { user: { name: string; email: string } | null; isAdmin: boolean }) {
  const router = useRouter();
  if (!user) {
    return (
      <Link href="/auth/sign-in" className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Нэвтрэх">
        <UserIcon />
      </Link>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Миний бүртгэл" />}>
        <UserIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {/* Base UI: a group label must sit inside a Menu.Group, or opening the menu throws. */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">{user.name || user.email}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link href="/account" />}>
            <UserIcon /> Миний бүртгэл
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/account/orders" />}>
            <PackageIcon /> Захиалгууд
          </DropdownMenuItem>
          {isAdmin && (
            <DropdownMenuItem render={<Link href="/admin" />}>
              <LayoutDashboardIcon /> Хяналтын самбар
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={async () => {
            await authClient.signOut();
            router.push("/");
            router.refresh();
          }}
        >
          <LogOutIcon /> Гарах
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
