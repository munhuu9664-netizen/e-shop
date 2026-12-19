import { AlertTriangleIcon, ArrowDownRightIcon, ArrowUpRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { RevenueChart } from "@/components/admin/revenue-chart";
import { StatusBadge } from "@/components/admin/status-badge";
import { requireAdmin } from "@/lib/auth/session";
import { formatMnt } from "@/lib/money";
import { cn } from "@/lib/utils";
import { dashboardKpis, lowStock, paymentIssues, recentOrders, revenueSeries, topProducts } from "@/server/admin";

export const metadata: Metadata = { title: "Хяналтын самбар" };

const ISSUE_LABEL: Record<string, string> = {
  paid_needs_refund: "Төлөгдсөн ч нөөц дууссан — мөнгө буцаах",
  amount_mismatch: "Төлсөн дүн зөрсөн",
  create_failed: "Нэхэмжлэх үүсгэж чадаагүй",
  ebarimt_failed: "eBarimt олгож чадаагүй",
  ebarimt_pending: "eBarimt удаан хүлээгдэж буй",
  ebarimt_return_pending: "eBarimt буцаалт хүлээгдэж буй",
  ebarimt_missing: "eBarimt олгогдоогүй",
  event_signature_invalid: "Callback-ийн гарын үсэг буруу",
  event_confirm_failed: "Callback баталгаажуулж чадаагүй",
  event_check_failed: "Cron төлөв шалгаж чадаагүй",
};

function Delta({ now, prev }: { now: number; prev: number }) {
  if (!prev) return <span className="text-xs text-muted-foreground">өмнөх 30 хоногт өгөгдөлгүй</span>;
  const pct = ((now - prev) / prev) * 100;
  const up = pct >= 0;
  const Icon = up ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs", up ? "text-emerald-700" : "text-rose-700")}>
      <Icon className="size-3.5" />
      {Math.abs(pct).toFixed(1)}% <span className="text-muted-foreground">өмнөх 30 хоногоос</span>
    </span>
  );
}

const fmtDate = (d: Date) => new Date(d).toLocaleString("mn-MN", { timeZone: "Asia/Ulaanbaatar", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function AdminDashboard({ searchParams }: PageProps<"/admin">) {
  await requireAdmin("/admin");
  const range = (await searchParams).range === "90" ? 90 : 30;
  const [kpi, series, top, low, recent, issues] = await Promise.all([dashboardKpis(), revenueSeries(range), topProducts(), lowStock(), recentOrders(), paymentIssues()]);

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <h1 className="text-4xl italic">Хяналтын самбар</h1>

      {issues.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/60 p-5" data-testid="payment-issues">
          <h2 className="flex items-center gap-2 font-medium text-rose-900">
            <AlertTriangleIcon className="size-4" /> Анхаарах шаардлагатай ({issues.length})
          </h2>
          <ul className="divide-y divide-rose-100 text-sm">
            {issues.map((i, n) => (
              <li key={n} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {ISSUE_LABEL[i.kind] ?? i.kind}
                  {i.detail && <span className="ml-2 font-mono text-xs text-muted-foreground">{i.detail}</span>}
                </span>
                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                  {fmtDate(i.at)}
                  {i.orderId && (
                    <Link href={`/admin/orders/${i.orderId}`} className="font-mono text-foreground underline underline-offset-2">
                      ORD-{i.orderId}
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Орлого (30 хоног)", value: formatMnt(kpi.revenue), now: kpi.revenue, prev: kpi.prevRevenue, id: "kpi-revenue" },
          { label: "Захиалга", value: kpi.orders.toLocaleString("en-US"), now: kpi.orders, prev: kpi.prevOrders, id: "kpi-orders" },
          { label: "Дундаж захиалга", value: formatMnt(kpi.aov), now: kpi.aov, prev: kpi.prevAov, id: "kpi-aov" },
        ].map((k) => (
          <div key={k.label} className="space-y-1 rounded-2xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">{k.label}</p>
            <p className="text-3xl tabular-nums" data-testid={k.id}>
              {k.value}
            </p>
            <Delta now={k.now} prev={k.prev} />
          </div>
        ))}
      </section>

      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Орлого</h2>
          <div className="flex rounded-full border p-0.5 text-xs">
            {[30, 90].map((r) => (
              <Link key={r} href={r === 30 ? "/admin" : "/admin?range=90"} scroll={false} className={cn("rounded-full px-3 py-1", range === r ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
                {r} хоног
              </Link>
            ))}
          </div>
        </div>
        <RevenueChart data={series} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border bg-card p-5">
          <h2 className="font-medium">Шилдэг 5 бараа (30 хоног)</h2>
          <ol className="divide-y text-sm">
            {top.map((p, i) => (
              <li key={`${p.product_id}-${i}`} className="flex justify-between gap-3 py-2">
                <span>
                  <span className="mr-2 text-muted-foreground">{i + 1}.</span>
                  {p.product_id ? <Link href={`/admin/products/${p.product_id}`} className="hover:underline">{p.name}</Link> : p.name}
                  <span className="ml-2 text-xs text-muted-foreground">{p.qty} ш</span>
                </span>
                <span className="tabular-nums">{formatMnt(p.revenue)}</span>
              </li>
            ))}
            {top.length === 0 && <li className="py-2 text-muted-foreground">Борлуулалт алга.</li>}
          </ol>
        </section>

        <section className="space-y-3 rounded-2xl border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Нөөц багатай</h2>
            <Link href="/admin/inventory?low=1" className="text-xs text-muted-foreground underline underline-offset-2">
              Бүгдийг харах
            </Link>
          </div>
          <ul className="divide-y text-sm" data-testid="low-stock">
            {low.map((v) => (
              <li key={v.id} className="flex justify-between gap-3 py-2">
                <span>
                  {v.name}
                  <span className="ml-2 text-xs text-muted-foreground">{[v.color, v.size].filter(Boolean).join(" · ") || v.sku}</span>
                </span>
                <span className={cn("tabular-nums", v.stock === 0 ? "text-rose-700" : "text-amber-700")}>{v.stock === 0 ? "Дууссан" : `${v.stock} ш`}</span>
              </li>
            ))}
            {low.length === 0 && <li className="py-2 text-muted-foreground">Бүх бараа хангалттай.</li>}
          </ul>
        </section>
      </div>

      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Сүүлийн захиалгууд</h2>
          <Link href="/admin/orders" className="text-xs text-muted-foreground underline underline-offset-2">
            Бүх захиалга
          </Link>
        </div>
        <ul className="divide-y text-sm">
          {recent.map((o) => (
            <li key={o.id}>
              <Link href={`/admin/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-3 py-2.5 hover:bg-muted/40">
                <span className="flex items-center gap-3">
                  <span className="font-mono">ORD-{o.id}</span>
                  <span className="text-muted-foreground">{o.name}</span>
                </span>
                <span className="flex items-center gap-3">
                  <StatusBadge status={o.status} />
                  <span className="w-28 text-right tabular-nums">{formatMnt(o.total_mnt)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
