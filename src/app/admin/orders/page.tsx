import { SearchIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PAYMENT_STATUS_LABEL, StatusBadge } from "@/components/admin/status-badge";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth/session";
import { formatMnt } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listOrders, orderCounts, ORDER_TABS, ORDERS_PAGE_SIZE, type OrderTab } from "@/server/admin";

export const metadata: Metadata = { title: "Захиалга" };

const TAB_LABEL: Record<OrderTab, string> = {
  all: "Бүгд",
  pending: "Төлбөр хүлээж буй",
  paid: "Төлөгдсөн",
  processing: "Бэлтгэж буй",
  shipped: "Хүргэлтэд",
  delivered: "Хүргэгдсэн",
  refunds: "Буцаалт",
  cancelled: "Цуцлагдсан",
};

export default async function AdminOrders({ searchParams }: PageProps<"/admin/orders">) {
  await requireAdmin("/admin/orders");
  const sp = await searchParams;
  const tab = (ORDER_TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as OrderTab) : "all";
  const query = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const [{ total, list }, counts] = await Promise.all([listOrders({ tab, query, page }), orderCounts()]);
  const pages = Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE));
  const href = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const v = { tab, q: query, page, ...over };
    if (v.tab && v.tab !== "all") p.set("tab", String(v.tab));
    if (v.q) p.set("q", String(v.q));
    if (v.page && Number(v.page) > 1) p.set("page", String(v.page));
    const s = p.toString();
    return s ? `/admin/orders?${s}` : "/admin/orders";
  };
  const count = (t: OrderTab) =>
    t === "all" ? Object.values(counts).reduce((a, b) => a + b, 0) : t === "refunds" ? (counts.refunded ?? 0) + (counts.partially_refunded ?? 0) : (counts[t] ?? 0);

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl italic">Захиалга</h1>
        <form action="/admin/orders" className="relative w-full max-w-xs" role="search">
          {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={query} placeholder="ORD-1042, имэйл, нэр, утас" className="rounded-full pl-9" aria-label="Захиалга хайх" />
        </form>
      </div>

      <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1 text-sm" aria-label="Төлөвөөр шүүх">
        {ORDER_TABS.map((t) => (
          <Link
            key={t}
            href={href({ tab: t, page: 1 })}
            aria-current={tab === t ? "page" : undefined}
            className={cn("shrink-0 rounded-full border px-3 py-1.5", tab === t ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground")}
          >
            {TAB_LABEL[t]} <span className="ml-1 opacity-70">{count(t)}</span>
          </Link>
        ))}
      </nav>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-normal">Захиалга</th>
              <th className="px-4 py-3 font-normal">Хэрэглэгч</th>
              <th className="px-4 py-3 font-normal">Огноо</th>
              <th className="px-4 py-3 font-normal">Төлөв</th>
              <th className="px-4 py-3 font-normal">Төлбөр</th>
              <th className="px-4 py-3 text-right font-normal">Дүн</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((o) => (
              <tr key={o.id} className="hover:bg-muted/40" data-testid="admin-order-row">
                <td className="px-4 py-3">
                  <Link href={`/admin/orders/${o.id}`} className="font-mono underline-offset-2 hover:underline">
                    ORD-{o.id}
                  </Link>
                  <span className="ml-2 text-xs text-muted-foreground">{o.items} ш</span>
                </td>
                <td className="px-4 py-3">
                  <div>{o.name}</div>
                  <div className="text-xs text-muted-foreground">{o.email}</div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                  {new Date(o.created_at).toLocaleString("mn-MN", { timeZone: "Asia/Ulaanbaatar", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={o.status} />
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground">{o.payment_status ? (PAYMENT_STATUS_LABEL[o.payment_status] ?? o.payment_status) : "—"}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatMnt(o.total_mnt)}
                  {o.refunded_mnt > 0 && <div className="text-xs text-rose-700">−{formatMnt(o.refunded_mnt)}</div>}
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  Захиалга олдсонгүй.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-2 text-sm" aria-label="Хуудаслалт">
          {page > 1 && (
            <Link href={href({ page: page - 1 })} className="rounded-full border px-3 py-1.5">
              Өмнөх
            </Link>
          )}
          <span className="text-muted-foreground">
            {page} / {pages}
          </span>
          {page < pages && (
            <Link href={href({ page: page + 1 })} className="rounded-full border px-3 py-1.5">
              Дараах
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}
