import { DownloadIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireAdmin } from "@/lib/auth/session";
import { EBARIMT_FEE_MNT, VERIFY_FEE_PER_PAID_INVOICE_MNT } from "@/lib/constants";
import { parseRange } from "@/lib/finance";
import { formatMnt } from "@/lib/money";
import { financeRows } from "@/server/admin";

export const metadata: Metadata = { title: "Санхүү" };

export default async function FinancePage({ searchParams }: PageProps<"/admin/finance">) {
  await requireAdmin("/admin/finance");
  const sp = await searchParams;
  const { from, to } = parseRange(sp.from, sp.to);
  const rows = await financeRows(from, to);
  const sum = (k: "amount" | "qpayFee" | "toBank" | "verifyFee" | "refunded" | "net" | "vat") => rows.reduce((n, r) => n + r[k], 0);
  const money = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}₮`;

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <h1 className="text-4xl italic">Санхүү</h1>
      <form className="flex flex-wrap items-end gap-3" action="/admin/finance">
        <div className="space-y-1.5">
          <Label htmlFor="from">Эхлэх</Label>
          <Input id="from" type="date" name="from" defaultValue={from} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="to">Дуусах</Label>
          <Input id="to" type="date" name="to" defaultValue={to} />
        </div>
        <Button type="submit" variant="outline" className="rounded-full">
          Харах
        </Button>
        <Link href={`/admin/finance/export?from=${from}&to=${to}`} prefetch={false} className={cn(buttonVariants(), "rounded-full")} data-testid="finance-export">
          <DownloadIcon /> CSV татах
        </Link>
      </form>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Төлөгдсөн нэхэмжлэх", rows.length.toLocaleString("en-US")],
          ["Нийт төлсөн", money(sum("amount"))],
          ["Данс руу орсон (99%)", money(sum("toBank"))],
          ["Цэвэр (буцаалт, зардал хассан)", money(sum("net"))],
        ].map(([l, v]) => (
          <div key={l} className="rounded-2xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">{l}</p>
            <p className="text-2xl tabular-nums">{v}</p>
          </div>
        ))}
      </section>

      <p className="text-xs text-muted-foreground">
        1%-ийн төлөвлөгөө (Verify.MN docs, 2026-12-18): данс руу 99% орно, QPay 1% авна; Verify.MN төлөгдсөн нэхэмжлэх бүрд {VERIFY_FEE_PER_PAID_INVOICE_MNT}₮, eBarimt
        баримт/буцаалт бүрд {EBARIMT_FEE_MNT}₮-ийг төслийн үлдэгдлээс хасна. НӨАТ: {money(sum("vat"))} (олгогдсон баримтаар).
      </p>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-3 font-normal">Захиалга</th>
              <th className="px-3 py-3 font-normal">Огноо</th>
              <th className="px-3 py-3 text-right font-normal">Дүн</th>
              <th className="px-3 py-3 text-right font-normal">QPay 1%</th>
              <th className="px-3 py-3 text-right font-normal">Данс руу</th>
              <th className="px-3 py-3 text-right font-normal">Verify.MN</th>
              <th className="px-3 py-3 text-right font-normal">Буцаасан</th>
              <th className="px-3 py-3 text-right font-normal">Цэвэр</th>
              <th className="px-3 py-3 font-normal">ДДТД</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.order} data-testid="finance-row">
                <td className="px-3 py-2">
                  <Link href={`/admin/orders/${r.order.slice(4)}`} className="font-mono hover:underline">
                    {r.order}
                  </Link>
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                  {new Date(r.paidAt).toLocaleDateString("mn-MN", { timeZone: "Asia/Ulaanbaatar" })}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatMnt(r.amount)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{money(r.qpayFee)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.toBank)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{money(r.verifyFee)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-rose-700">{r.refunded ? `−${formatMnt(r.refunded)}` : ""}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.net)}</td>
                <td className="max-w-40 truncate px-3 py-2 font-mono text-xs text-muted-foreground">{r.ddtd}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                  Энэ хугацаанд төлбөр алга.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
