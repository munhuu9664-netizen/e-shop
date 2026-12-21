"use client";

import { XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { COMPARE_MIN } from "@/lib/cart-limits";
import { compareHref, useCompare } from "@/lib/compare-store";

/** /compare without (enough) products in the URL: restore from the tray if possible. */
export function CompareFromStore() {
  const { items } = useCompare();
  const router = useRouter();
  const ready = items.length >= COMPARE_MIN;
  useEffect(() => {
    if (ready) router.replace(compareHref(items));
  }, [ready, items, router]);
  if (ready) return <p className="text-sm text-muted-foreground">Ачаалж байна…</p>;
  return (
    <div className="space-y-4 py-10 text-center">
      <p className="font-heading text-2xl italic">Харьцуулах бараа сонгоогүй байна</p>
      <p className="text-sm text-muted-foreground">Барааны хуудсан дээрх «Харьцуулах» товчоор 2–4 бараа сонгоно уу.</p>
      <Link href="/products" className={cn(buttonVariants(), "rounded-full")}>
        Бараа үзэх
      </Link>
    </div>
  );
}

/** Removes a product from the comparison (URL and tray). */
export function CompareRemove({ id, slug, name, slugs }: { id: number; slug: string; name: string; slugs: string[] }) {
  const { remove } = useCompare();
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={`${name}-г харьцуулалтаас хасах`}
      onClick={() => {
        remove(id);
        const rest = slugs.filter((s) => s !== slug);
        router.replace(rest.length ? compareHref(rest.map((s) => ({ slug: s }))) : "/compare");
      }}
    >
      <XIcon />
    </Button>
  );
}
