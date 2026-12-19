import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminMobileNav, AdminSidebarNav } from "@/components/admin/admin-nav";
import { LogoMark } from "@/components/shop/logo";
import { STORE_NAME } from "@/lib/constants";

export const metadata: Metadata = { title: { default: "Админ", template: `%s · Админ · ${STORE_NAME}` }, robots: { index: false, follow: false } };

// Static shell only. Every admin page and action calls requireAdmin() itself (a layout
// does not re-run on client navigation, so it cannot be the guard).
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-svh flex-col bg-muted/30 lg:flex-row">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col gap-6 border-r bg-background px-4 py-5 lg:flex">
        <Link href="/admin" className="flex items-center gap-2.5 px-2">
          <LogoMark className="size-7" />
          <span className="font-heading text-xl italic">{STORE_NAME}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">admin</span>
        </Link>
        <Suspense>
          <AdminSidebarNav />
        </Suspense>
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur lg:hidden">
        <Suspense>
          <AdminMobileNav />
        </Suspense>
        <LogoMark className="size-6" />
        <span className="font-heading text-lg italic">{STORE_NAME} · админ</span>
      </header>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
