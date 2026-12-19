"use client";

import { HeartIcon, LogOutIcon, ReceiptIcon, UserRoundIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/server/account-actions";

const LINKS = [
  { href: "/account", label: "Миний бүртгэл", icon: UserRoundIcon, exact: true },
  { href: "/account/orders", label: "Захиалгууд", icon: ReceiptIcon },
  { href: "/wishlist", label: "Хадгалсан бараа", icon: HeartIcon },
] as const;

/** Column on desktop, scrollable pill row on mobile. */
export function AccountNav() {
  const path = usePathname();
  return (
    <nav aria-label="Бүртгэлийн цэс" className="-mx-1 flex gap-1 overflow-x-auto pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:pb-0">
      {LINKS.map((l) => {
        const active = "exact" in l && l.exact ? path === l.href : path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-3 rounded-full px-4 py-2 text-sm whitespace-nowrap transition-colors hover:bg-muted lg:rounded-xl lg:px-3",
              active && "bg-muted font-medium text-foreground",
            )}
          >
            <l.icon className="size-4 text-muted-foreground" strokeWidth={1.75} />
            {l.label}
          </Link>
        );
      })}
      <form action={signOutAction} className="shrink-0 lg:mt-4">
        <button className="flex w-full items-center gap-3 rounded-full px-4 py-2 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted lg:rounded-xl lg:px-3">
          <LogOutIcon className="size-4" strokeWidth={1.75} /> Гарах
        </button>
      </form>
    </nav>
  );
}
