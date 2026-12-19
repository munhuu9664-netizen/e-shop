import { SearchIcon } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { StockCells } from "@/components/admin/stock-cell";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth/session";
import { formatMnt } from "@/lib/money";
import { cn } from "@/lib/utils";
import { inventory } from "@/server/admin";

export const metadata: Metadata = { title: "Нөөц" };

export default async function InventoryPage({ searchParams }: PageProps<"/admin/inventory">) {
  await requireAdmin("/admin/inventory");
  const sp = await searchParams;
  const lowOnly = sp.low === "1";
  const query = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const rows = await inventory({ lowOnly, query });
  const qs = (low: boolean) => {
    const p = new URLSearchParams();
    if (low) p.set("low", "1");
    if (query) p.set("q", query);
    const s = p.toString();
    return s ? `/admin/inventory?${s}` : "/admin/inventory";
  };

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl italic">Нөөц</h1>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={qs(!lowOnly)}
            aria-pressed={lowOnly}
            className={cn("rounded-full border px-3 py-1.5 text-sm", lowOnly ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground")}
          >
            Зөвхөн нөөц багатай
          </Link>
          <form action="/admin/inventory" className="relative w-64" role="search">
            {lowOnly && <input type="hidden" name="low" value="1" />}
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input name="q" defaultValue={query} placeholder="Нэр эсвэл SKU" className="rounded-full pl-9" aria-label="Нөөц хайх" />
          </form>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">Нөөцийг засаад талбараас гарахад хадгалагдана. Төлбөр хүлээж буй захиалгын 30 минутын нөөц энд аль хэдийн хасагдсан байна.</p>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-normal">Бараа</th>
              <th className="px-4 py-3 font-normal">SKU</th>
              <th className="px-4 py-3 font-normal">Үнэ</th>
              <th className="px-4 py-3 font-normal">Нөөц</th>
              <th className="px-4 py-3 font-normal">Доод хязгаар</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((v) => {
              const label = `${v.name}${v.color || v.size ? ` (${[v.color, v.size].filter(Boolean).join(", ")})` : ""}`;
              return (
                <tr key={v.id} data-testid="inventory-row">
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-3">
                      {v.image ? (
                        <Image src={v.image} alt="" width={40} height={40} className="size-10 rounded-lg bg-muted object-cover" />
                      ) : (
                        <div className="size-10 rounded-lg bg-muted" />
                      )}
                      <div>
                        <Link href={`/admin/products/${v.product_id}`} className="hover:underline">
                          {v.name}
                        </Link>
                        <div className="text-xs text-muted-foreground">
                          {[v.color, v.size].filter(Boolean).join(" · ")}
                          {v.status === "draft" && <span className="ml-2 rounded bg-muted px-1.5">ноорог</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2 font-mono text-xs">{v.sku}</td>
                  <td className="px-4 py-2 tabular-nums">{formatMnt(v.price_mnt)}</td>
                  <StockCells key={`${v.id}:${v.stock}:${v.threshold}`} variantId={v.id} stock={v.stock} threshold={v.threshold} label={label} />
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  Илэрц алга.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
