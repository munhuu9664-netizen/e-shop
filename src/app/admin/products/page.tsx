import { PlusIcon, SearchIcon } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth/session";
import { formatMnt } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listProductsAdmin } from "@/server/admin";

export const metadata: Metadata = { title: "Бараа" };

const STATUS = { all: "Бүгд", active: "Идэвхтэй", draft: "Ноорог", archived: "Архив" } as const;
type S = keyof typeof STATUS;

export default async function AdminProducts({ searchParams }: PageProps<"/admin/products">) {
  await requireAdmin("/admin/products");
  const sp = await searchParams;
  const status: S = typeof sp.status === "string" && sp.status in STATUS ? (sp.status as S) : "all";
  const query = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const list = await listProductsAdmin({ status, query });

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl italic">Бараа</h1>
        <div className="flex flex-wrap items-center gap-3">
          <form action="/admin/products" className="relative w-64" role="search">
            {status !== "all" && <input type="hidden" name="status" value={status} />}
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input name="q" defaultValue={query} placeholder="Нэр, slug, SKU" className="rounded-full pl-9" aria-label="Бараа хайх" />
          </form>
          <Link href="/admin/products/new" className={cn(buttonVariants(), "rounded-full")}>
            <PlusIcon /> Шинэ бараа
          </Link>
        </div>
      </div>
      <nav className="flex gap-1 text-sm" aria-label="Төлөвөөр шүүх">
        {(Object.keys(STATUS) as S[]).map((s) => (
          <Link
            key={s}
            href={`/admin/products${s === "all" ? "" : `?status=${s}`}`}
            aria-current={status === s ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1.5", status === s ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground")}
          >
            {STATUS[s]}
          </Link>
        ))}
      </nav>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-normal">Бараа</th>
              <th className="px-4 py-3 font-normal">Ангилал</th>
              <th className="px-4 py-3 font-normal">Төлөв</th>
              <th className="px-4 py-3 font-normal">Үнэ</th>
              <th className="px-4 py-3 text-right font-normal">Нөөц</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((p) => (
              <tr key={p.id} className={cn("hover:bg-muted/40", p.status === "archived" && "opacity-60")} data-testid="admin-product-row">
                <td className="px-4 py-2">
                  <Link href={`/admin/products/${p.id}`} className="flex items-center gap-3">
                    {p.image ? <Image src={p.image} alt="" width={40} height={40} className="size-10 rounded-lg bg-muted object-cover" /> : <div className="size-10 rounded-lg bg-muted" />}
                    <span>
                      <span className="hover:underline">{p.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {p.variants} хувилбар · /{p.slug}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-2 text-muted-foreground">{p.category}</td>
                <td className="px-4 py-2">
                  <span className={cn("rounded-full px-2.5 py-0.5 text-xs", p.status === "active" ? "bg-emerald-100 text-emerald-900" : "bg-muted text-muted-foreground")}>
                    {STATUS[p.status as S] ?? p.status}
                  </span>
                </td>
                <td className="px-4 py-2 tabular-nums">{p.min_price === p.max_price ? formatMnt(p.min_price) : `${formatMnt(p.min_price)} – ${formatMnt(p.max_price)}`}</td>
                <td className={cn("px-4 py-2 text-right tabular-nums", p.stock === 0 && "text-rose-700")}>{p.stock}</td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  Бараа олдсонгүй.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
