"use client";

import { ScaleIcon, XIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { COMPARE_MAX, COMPARE_MIN } from "@/lib/cart-limits";
import { compareHref, useCompare, type CompareItem } from "@/lib/compare-store";
import { cn } from "@/lib/utils";

export function CompareTray() {
  const { items, remove, clear } = useCompare();
  const pathname = usePathname();
  if (items.length === 0 || pathname === "/compare") return null;
  const ready = items.length >= COMPARE_MIN;
  return (
    <>
    {/* Spacer so the fixed tray never covers the end of the footer. */}
    <div aria-hidden className="dark h-16 bg-background" />
    <aside
      aria-label="Харьцуулах жагсаалт"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.15)] backdrop-blur supports-backdrop-filter:bg-background/80"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <ScaleIcon className="hidden size-5 shrink-0 text-caramel sm:block" />
        <ul className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
          {items.map((i) => (
            <li key={i.id} className="relative flex shrink-0 items-center gap-2 rounded-full border bg-card py-1 pr-1 pl-1">
              <span className="relative size-8 overflow-hidden rounded-full bg-secondary">
                {i.image && <Image src={i.image} alt="" fill sizes="32px" className="object-cover" />}
              </span>
              <span className="hidden max-w-32 truncate text-xs md:inline">{i.name}</span>
              <Button variant="ghost" size="icon-xs" className="rounded-full" aria-label={`${i.name} хасах`} onClick={() => remove(i.id)}>
                <XIcon />
              </Button>
            </li>
          ))}
          {Array.from({ length: COMPARE_MAX - items.length }, (_, k) => (
            <li key={`empty-${k}`} aria-hidden className="hidden size-10 shrink-0 rounded-full border border-dashed sm:block" />
          ))}
        </ul>
        <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={clear}>
          Цэвэрлэх
        </Button>
        {ready ? (
          <Link href={compareHref(items)} className={cn(buttonVariants(), "rounded-full")}>
            Харьцуулах ({items.length})
          </Link>
        ) : (
          <Button className="rounded-full" disabled title={`Дор хаяж ${COMPARE_MIN} бараа сонгоно уу`}>
            {COMPARE_MIN - items.length} бараа нэмнэ үү
          </Button>
        )}
      </div>
    </aside>
    </>
  );
}

export function CompareToggle({ item, className }: { item: CompareItem; className?: string }) {
  const { has, add, remove } = useCompare();
  const on = has(item.id);
  return (
    <Button
      variant="outline"
      className={cn("rounded-full", on && "border-primary", className)}
      aria-pressed={on}
      onClick={() => {
        if (on) return remove(item.id);
        if (!add(item)) toast.info(`Хамгийн ихдээ ${COMPARE_MAX} бараа харьцуулна.`);
      }}
    >
      <ScaleIcon /> {on ? "Харьцуулж байна" : "Харьцуулах"}
    </Button>
  );
}
