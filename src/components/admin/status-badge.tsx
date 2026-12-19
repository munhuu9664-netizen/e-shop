import { ORDER_STATUS_LABEL } from "@/lib/order-status";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900",
  paid: "bg-emerald-100 text-emerald-900",
  processing: "bg-sky-100 text-sky-900",
  shipped: "bg-indigo-100 text-indigo-900",
  delivered: "bg-stone-200 text-stone-900",
  cancelled: "bg-muted text-muted-foreground",
  refunded: "bg-rose-100 text-rose-900",
  partially_refunded: "bg-rose-50 text-rose-900",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", TONE[status] ?? "bg-muted", className)} data-status={status}>
      {ORDER_STATUS_LABEL[status] ?? status}
    </span>
  );
}

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  creating: "Үүсгэж буй",
  open: "Нээлттэй",
  paid: "Төлөгдсөн",
  expired: "Хугацаа дууссан",
  create_failed: "Үүсгэж чадаагүй",
  amount_mismatch: "Дүн зөрсөн",
  paid_needs_refund: "Буцаах шаардлагатай",
};

export const RECEIPT_STATUS_LABEL: Record<string, string> = {
  pending: "Олгож буй",
  issued: "Олгогдсон",
  failed: "Амжилтгүй",
  returned: "Буцаагдсан",
  return_pending: "Буцааж буй",
};
