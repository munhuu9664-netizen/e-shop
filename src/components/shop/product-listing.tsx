import { CheckIcon, XIcon } from "lucide-react";
import Link from "next/link";
import {
  applyListing,
  facets,
  listingHref,
  parseListingParams,
  PRICE_PRESETS,
  RATING_OPTIONS,
  SORTS,
  toggle,
  type ListingState,
} from "@/lib/catalog";
import { formatMnt } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getActiveCatalog, getCategories, searchProductIds } from "@/server/catalog";
import { MobileFilters, SortSelect } from "./listing-controls";
import { ProductCard } from "./product-card";

type Props = {
  basePath: string;
  fixedCategory?: string | null;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function FilterLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={cn("flex items-center gap-2.5 rounded-lg py-1.5 text-sm", active ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
    >
      <span className={cn("grid size-4 shrink-0 place-items-center rounded border", active && "border-primary bg-primary text-primary-foreground")}>
        {active && <CheckIcon className="size-3" />}
      </span>
      {children}
    </Link>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-1 border-b py-5 first:pt-0">
      <legend className="mb-2 text-sm">{title}</legend>
      {children}
    </fieldset>
  );
}

export async function ProductListing({ basePath, fixedCategory = null, searchParams }: Props) {
  const raw = await searchParams;
  const state = parseListingParams(raw, fixedCategory);
  const [catalog, categories, searchIds] = await Promise.all([
    getActiveCatalog(),
    getCategories(),
    state.q ? searchProductIds(state.q) : Promise.resolve(null),
  ]);
  const { items, total, page, pageCount } = applyListing(catalog, state, searchIds);
  const scope = state.category ? catalog.filter((p) => p.categorySlug === state.category) : catalog;
  const { colors, sizes } = facets(scope);
  const href = (patch: Partial<ListingState>) => listingHref(basePath, state, patch, fixedCategory);

  const chips: { label: string; href: string }[] = [];
  if (state.q) chips.push({ label: `«${state.q}»`, href: href({ q: "" }) });
  if (state.category && !fixedCategory)
    chips.push({ label: categories.find((c) => c.slug === state.category)?.name ?? state.category, href: href({ category: null }) });
  if (state.minPrice != null || state.maxPrice != null)
    chips.push({
      label: `${state.minPrice != null ? formatMnt(state.minPrice) : "0₮"} – ${state.maxPrice != null ? formatMnt(state.maxPrice) : "∞"}`,
      href: href({ minPrice: null, maxPrice: null }),
    });
  for (const c of state.colors) chips.push({ label: c, href: href({ colors: state.colors.filter((x) => x !== c) }) });
  for (const s of state.sizes) chips.push({ label: `Хэмжээ ${s}`, href: href({ sizes: state.sizes.filter((x) => x !== s) }) });
  if (state.rating != null) chips.push({ label: `${state.rating}+ од`, href: href({ rating: null }) });
  if (state.inStock) chips.push({ label: "Нөөцтэй", href: href({ inStock: false }) });

  const filters = (
    <div>
      {!fixedCategory && (
        <FilterGroup title="Ангилал">
          {categories.map((c) => (
            <FilterLink key={c.slug} href={href({ category: state.category === c.slug ? null : c.slug })} active={state.category === c.slug}>
              {c.name} <span className="ml-auto text-xs">{c.productCount}</span>
            </FilterLink>
          ))}
        </FilterGroup>
      )}
      <FilterGroup title="Үнэ">
        {PRICE_PRESETS.map((p) => {
          const active = state.minPrice === p.min && state.maxPrice === p.max;
          return (
            <FilterLink key={p.label} href={href(active ? { minPrice: null, maxPrice: null } : { minPrice: p.min, maxPrice: p.max })} active={active}>
              {p.label}
            </FilterLink>
          );
        })}
      </FilterGroup>
      {colors.length > 0 && (
        <FilterGroup title="Өнгө">
          {colors.map((c) => (
            <FilterLink key={c.name} href={href({ colors: toggle(state.colors, c.name) })} active={state.colors.includes(c.name)}>
              <span className="size-3.5 rounded-full border" style={{ backgroundColor: c.hex }} aria-hidden />
              {c.name}
            </FilterLink>
          ))}
        </FilterGroup>
      )}
      {sizes.length > 0 && (
        <FilterGroup title="Хэмжээ">
          <div className="flex flex-wrap gap-2">
            {sizes.map((s) => {
              const active = state.sizes.includes(s);
              return (
                <Link
                  key={s}
                  href={href({ sizes: toggle(state.sizes, s) })}
                  scroll={false}
                  aria-current={active ? "true" : undefined}
                  className={cn("min-w-10 rounded-full border px-3 py-1.5 text-center text-xs", active ? "border-primary bg-primary text-primary-foreground" : "hover:border-foreground")}
                >
                  {s}
                </Link>
              );
            })}
          </div>
        </FilterGroup>
      )}
      <FilterGroup title="Үнэлгээ">
        {RATING_OPTIONS.map((r) => (
          <FilterLink key={r} href={href({ rating: state.rating === r ? null : r })} active={state.rating === r}>
            {r}+ од
          </FilterLink>
        ))}
      </FilterGroup>
      <FilterGroup title="Нөөц">
        <FilterLink href={href({ inStock: !state.inStock })} active={state.inStock}>
          Зөвхөн нөөцтэй
        </FilterLink>
      </FilterGroup>
    </div>
  );

  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_1fr]">
      <aside className="hidden lg:block" aria-label="Шүүлтүүр">
        {filters}
      </aside>
      <section className="space-y-6" aria-label="Бараа">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <MobileFilters count={chips.length}>{filters}</MobileFilters>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {total} бараа
            </p>
          </div>
          <SortSelect
            value={state.sort}
            options={Object.entries(SORTS).map(([value, label]) => ({ value, label, href: href({ sort: value as ListingState["sort"] }) }))}
          />
        </div>

        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {chips.map((c) => (
              <Link key={c.label} href={c.href} scroll={false} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs hover:bg-accent">
                {c.label} <XIcon className="size-3" aria-label="хасах" />
              </Link>
            ))}
            <Link href={basePath} scroll={false} className="text-xs text-muted-foreground underline underline-offset-4">
              Бүгдийг арилгах
            </Link>
          </div>
        )}

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed px-6 py-20 text-center">
            <p className="font-heading text-2xl italic">Таарах бараа олдсонгүй</p>
            <p className="mt-2 text-sm text-muted-foreground">Шүүлтүүрээ багасгаад дахин оролдоно уу.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 md:grid-cols-3">
            {items.map((p, i) => (
              <ProductCard key={p.id} product={p} priority={i < 3} />
            ))}
          </div>
        )}

        {pageCount > 1 && (
          <nav className="flex items-center justify-center gap-2 pt-6" aria-label="Хуудаслалт">
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
              <Link
                key={n}
                href={href({ page: n })}
                aria-current={n === page ? "page" : undefined}
                className={cn("grid size-9 place-items-center rounded-full text-sm", n === page ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
              >
                {n}
              </Link>
            ))}
          </nav>
        )}
      </section>
    </div>
  );
}

export function ListingSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_1fr]" aria-busy="true" aria-label="Ачаалж байна">
      <div className="hidden space-y-3 lg:block">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-4 w-40 animate-pulse rounded-full bg-muted" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-6 md:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="aspect-4/5 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
