import Link from "next/link";
import { cn } from "@/lib/utils";

export const LEGAL_PAGES = [
  { href: "/legal/terms", label: "Үйлчилгээний нөхцөл" },
  { href: "/legal/privacy", label: "Нууцлалын бодлого" },
  { href: "/legal/shipping-returns", label: "Хүргэлт ба буцаалт" },
] as const;

/** Tabs + the "draft, have a lawyer review" notice (prompt §12). Server component: each page passes its own path. */
export function LegalHeader({ current, updated }: { current: (typeof LEGAL_PAGES)[number]["href"]; updated: string }) {
  return (
    <header className="space-y-6">
      <nav aria-label="Хууль эрх зүйн баримт" className="flex flex-wrap gap-2">
        {LEGAL_PAGES.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            aria-current={current === p.href ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm no-underline!",
              current === p.href ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      <p role="note" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Ноорог баримт бичиг ({updated}). <strong>[Хаалтанд]</strong> байгаа хэсгийг бөглөж, нийтлэхээс өмнө хуульчаар хянуулна.
      </p>
    </header>
  );
}
