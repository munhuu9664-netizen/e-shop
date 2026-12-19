"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { updateStockAction } from "@/server/admin-actions";

/** Inline stock + low-stock threshold editor; saves on blur (or Enter), reverts on error. */
export function StockCells({ variantId, stock, threshold, label }: { variantId: number; stock: number; threshold: number; label: string }) {
  const [saved, setSaved] = useState({ stock, threshold });
  const [draft, setDraft] = useState({ stock: String(stock), threshold: String(threshold) });
  const [pending, start] = useTransition();

  const save = () => {
    const next = { stock: Number(draft.stock), threshold: Number(draft.threshold) };
    if (next.stock === saved.stock && next.threshold === saved.threshold) return;
    if (!Number.isInteger(next.stock) || next.stock < 0 || !Number.isInteger(next.threshold) || next.threshold < 0) {
      toast.error("0-ээс их бүхэл тоо оруулна уу.");
      setDraft({ stock: String(saved.stock), threshold: String(saved.threshold) });
      return;
    }
    start(async () => {
      const r = await updateStockAction({ variantId, ...next });
      if (r?.ok) {
        setSaved(next);
        toast.success(`${label}: хадгалагдлаа`);
      } else {
        toast.error(r?.error ?? "Хадгалж чадсангүй.");
        setDraft({ stock: String(saved.stock), threshold: String(saved.threshold) });
      }
    });
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
    if (e.key === "Escape") {
      setDraft({ stock: String(saved.stock), threshold: String(saved.threshold) });
      e.currentTarget.blur();
    }
  };
  const low = saved.stock <= saved.threshold;

  return (
    <>
      <td className="px-4 py-2">
        <Input
          type="number"
          min={0}
          inputMode="numeric"
          value={draft.stock}
          onChange={(e) => setDraft((d) => ({ ...d, stock: e.target.value }))}
          onBlur={save}
          onKeyDown={onKey}
          disabled={pending}
          aria-label={`${label} нөөц`}
          className={cn("w-24 tabular-nums", low && "border-amber-400", saved.stock === 0 && "border-rose-400")}
          data-testid={`stock-${variantId}`}
        />
      </td>
      <td className="px-4 py-2">
        <Input
          type="number"
          min={0}
          inputMode="numeric"
          value={draft.threshold}
          onChange={(e) => setDraft((d) => ({ ...d, threshold: e.target.value }))}
          onBlur={save}
          onKeyDown={onKey}
          disabled={pending}
          aria-label={`${label} доод хязгаар`}
          className="w-20 tabular-nums"
        />
      </td>
    </>
  );
}
