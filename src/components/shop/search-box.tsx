"use client";

import { CameraIcon, SearchIcon, SparklesIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { normalize } from "@/lib/catalog";
import type { SearchEntry } from "@/lib/catalog-types";
import { formatMnt } from "@/lib/money";
import { cn } from "@/lib/utils";

type Option = { key: string; href: string; label: string; hint?: string; image?: string | null; icon?: "camera" | "sparkles" | "search" };

/**
 * Live-suggestion combobox (WAI-ARIA combobox pattern). Matching runs on the client-side
 * catalog index; Enter submits a full-text search to /products?q=…
 */
export function SearchBox({
  index,
  categories,
  popular,
  autoFocus = false,
  onNavigate,
}: {
  index: SearchEntry[];
  categories: { slug: string; name: string }[];
  popular: readonly string[];
  autoFocus?: boolean;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const groups = useMemo(() => {
    const q = normalize(query);
    if (!q) {
      return [
        { title: "Түгээмэл хайлт", options: popular.map((p): Option => ({ key: `p:${p}`, href: `/products?q=${encodeURIComponent(p)}`, label: p, icon: "search" })) },
        { title: "Ангилал", options: categories.map((c): Option => ({ key: `c:${c.slug}`, href: `/categories/${c.slug}`, label: c.name })) },
        {
          title: "Өөр аргаар",
          options: [
            { key: "visual", href: "/search/visual", label: "Зургаар хайх", icon: "camera" },
            { key: "stylist", href: "/?stylist=1", label: "Стилистээс асуух", icon: "sparkles" },
          ] satisfies Option[],
        },
      ];
    }
    const tokens = q.split(" ");
    const products = index
      .filter((e) => tokens.every((t) => e.terms.includes(t)))
      .slice(0, 5)
      .map((e): Option => ({ key: `s:${e.slug}`, href: `/products/${e.slug}`, label: e.name, hint: formatMnt(e.priceMnt), image: e.image }));
    const cats = categories
      .filter((c) => normalize(c.name).includes(q))
      .map((c): Option => ({ key: `c:${c.slug}`, href: `/categories/${c.slug}`, label: c.name, hint: "Ангилал" }));
    return [
      { title: "Бараа", options: products },
      { title: "Ангилал", options: cats },
      { title: "", options: [{ key: "all", href: `/products?q=${encodeURIComponent(query.trim())}`, label: `«${query.trim()}» гэж бүгдээс хайх`, icon: "search" } satisfies Option] },
    ].filter((g) => g.options.length);
  }, [query, index, categories, popular]);

  const flat = groups.flatMap((g) => g.options);

  function go(href: string) {
    setOpen(false);
    setActive(-1);
    onNavigate?.();
    router.push(href);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % flat.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? flat.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0 && flat[active]) go(flat[active].href);
      else if (query.trim()) go(`/products?q=${encodeURIComponent(query.trim())}`);
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  let n = -1;
  return (
    <div className="relative w-full">
      <div className="flex items-center gap-2 rounded-full border bg-card px-4 focus-within:ring-2 focus-within:ring-ring/50">
        <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label="Бараа хайх"
          placeholder="Ваар, ноолуур, гэрэл…"
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      {open && flat.length > 0 && (
        <div id={listId} role="listbox" className="absolute inset-x-0 top-12 z-50 max-h-[70vh] overflow-auto rounded-2xl border bg-popover p-2 shadow-lg">
          {groups.map((g) => (
            <div key={g.title || "more"} role="group" aria-label={g.title || undefined} className="py-1">
              {g.title && <p className="px-3 py-1.5 text-xs text-muted-foreground">{g.title}</p>}
              {g.options.map((o) => {
                n += 1;
                const i = n;
                return (
                  <Link
                    key={o.key}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={active === i}
                    href={o.href}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.preventDefault();
                      go(o.href);
                    }}
                    className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm", active === i ? "bg-muted" : "hover:bg-muted")}
                  >
                    {o.image ? (
                      <Image src={o.image} alt="" width={32} height={40} className="h-10 w-8 rounded-md object-cover" />
                    ) : o.icon === "camera" ? (
                      <CameraIcon className="size-4 text-muted-foreground" />
                    ) : o.icon === "sparkles" ? (
                      <SparklesIcon className="size-4 text-caramel" />
                    ) : o.icon === "search" ? (
                      <SearchIcon className="size-4 text-muted-foreground" />
                    ) : null}
                    <span className="flex-1 truncate">{o.label}</span>
                    {o.hint && <span className="text-xs text-muted-foreground tabular-nums">{o.hint}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
