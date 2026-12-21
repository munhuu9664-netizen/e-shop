import { PackageIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatMnt } from "@/lib/money";
import { ORDER_STATUS_LABEL } from "@/lib/order-status";
import type { OrderPreview } from "@/server/account";

const dateFmt = new Intl.DateTimeFormat("mn-MN", { year: "numeric", month: "short", day: "numeric", timeZone: "Asia/Ulaanbaatar" });

export function OrderList({ orders }: { orders: OrderPreview[] }) {
  return (
    <ul className="divide-y rounded-2xl border bg-card" data-testid="order-list">
      {orders.map((o) => (
        <li key={o.id} className="flex flex-wrap items-center gap-4 px-4 py-4 sm:px-5">
          <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
            {o.firstItem?.imageUrl ? (
              <Image src={o.firstItem.imageUrl} alt="" fill sizes="56px" className="object-cover" />
            ) : (
              <PackageIcon className="size-5 text-muted-foreground" strokeWidth={1.5} />
            )}
          </span>
          <span className="min-w-0 flex-1 space-y-0.5 text-sm">
            <Link href={`/account/orders/${o.id}`} className="font-mono font-medium hover:underline">
              ORD-{o.id}
            </Link>
            <span className="block truncate text-muted-foreground">
              {o.firstItem?.name ?? "—"}
              {o.itemCount > 1 && ` +${o.itemCount - 1}`} · {dateFmt.format(o.createdAt)}
            </span>
          </span>
          <span className="flex w-full items-center justify-end gap-3 text-sm sm:w-auto">
            <span className="rounded-full border px-2.5 py-0.5 text-xs" data-status={o.status}>
              {ORDER_STATUS_LABEL[o.status] ?? o.status}
            </span>
            {o.status === "pending" && (
              <Link href={`/checkout/pay/${o.id}`} className={cn(buttonVariants({ size: "sm" }), "rounded-full")}>
                Төлбөр үргэлжлүүлэх
              </Link>
            )}
            <span className="tabular-nums">{formatMnt(o.totalMnt)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function NoOrders() {
  return (
    <div className="space-y-3 rounded-2xl border border-dashed p-8 text-center text-sm">
      <p className="text-muted-foreground">Одоогоор захиалга алга.</p>
      <Link href="/products" className={cn(buttonVariants(), "rounded-full")}>
        Бараа үзэх
      </Link>
    </div>
  );
}
