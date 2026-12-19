import { formatMnt } from "@/lib/money";
import { cn } from "@/lib/utils";

export function Price({
  amount,
  compareAt,
  from = false,
  className,
}: {
  amount: number;
  compareAt?: number | null;
  from?: boolean;
  className?: string;
}) {
  const onSale = compareAt != null && compareAt > amount;
  return (
    <span className={cn("inline-flex items-baseline gap-2 tabular-nums", className)}>
      <span className={cn(onSale && "text-caramel")}>
        {from && <span className="text-muted-foreground">-аас </span>}
        {formatMnt(amount)}
      </span>
      {onSale && (
        <s className="text-sm text-muted-foreground" aria-label={`Хуучин үнэ ${formatMnt(compareAt)}`}>
          {formatMnt(compareAt)}
        </s>
      )}
    </span>
  );
}
