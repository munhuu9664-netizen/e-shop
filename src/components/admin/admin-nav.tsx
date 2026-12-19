"use client";

import { BanknoteIcon, BoxesIcon, LayoutDashboardIcon, MenuIcon, PackageIcon, ReceiptIcon, StoreIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export const ADMIN_LINKS = [
  { href: "/admin", label: "Хяналтын самбар", icon: LayoutDashboardIcon, exact: true },
  { href: "/admin/orders", label: "Захиалга", icon: ReceiptIcon },
  { href: "/admin/products", label: "Бараа", icon: PackageIcon },
  { href: "/admin/inventory", label: "Нөөц", icon: BoxesIcon },
  { href: "/admin/finance", label: "Санхүү", icon: BanknoteIcon },
] as const;

function Links({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label="Админ цэс">
      {ADMIN_LINKS.map((l) => {
        const active = "exact" in l && l.exact ? path === l.href : path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href}
            href={l.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors hover:bg-muted", active && "bg-muted font-medium text-foreground")}
          >
            <l.icon className="size-4 text-muted-foreground" strokeWidth={1.75} />
            {l.label}
          </Link>
        );
      })}
      <Link href="/" className="mt-4 flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-muted">
        <StoreIcon className="size-4" strokeWidth={1.75} /> Дэлгүүр рүү
      </Link>
    </nav>
  );
}

export function AdminSidebarNav() {
  return <Links />;
}

export function AdminMobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Цэс нээх" />}>
        <MenuIcon />
      </SheetTrigger>
      <SheetContent side="left" className="w-72 p-5">
        <SheetHeader className="p-0">
          <SheetTitle className="font-heading text-2xl italic">Админ</SheetTitle>
        </SheetHeader>
        <Links onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
