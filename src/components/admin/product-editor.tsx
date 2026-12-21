"use client";

import { ArchiveIcon, ExternalLinkIcon, PlusIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { STORE_NAME } from "@/lib/constants";
import { slugify, type ProductInput } from "@/lib/product-form";
import { cn } from "@/lib/utils";
import { saveProductAction, setProductStatusAction } from "@/server/product-actions";
import { MediaUploader, type MediaItem } from "./media-uploader";

type VariantRow = { id?: number; sku: string; color: string; size: string; price: string; compareAt: string; stock: string; threshold: string };
export type EditorProduct = {
  id?: number;
  name: string;
  slug: string;
  description: string;
  highlights: string[];
  categoryId: number | null;
  brand: string;
  tags: string[];
  specs: [string, string][];
  colors: { name: string; hex: string; image?: string }[];
  status: "draft" | "active" | "archived";
  deliveryZone: "all" | "ulaanbaatar_only";
  seoTitle: string | null;
  seoDescription: string | null;
  variants: { id?: number; sku: string; color: string | null; size: string | null; priceMnt: number; compareAtMnt: number | null; stock: number; lowStockThreshold: number }[];
  media: MediaItem[];
};

const toRow = (v: EditorProduct["variants"][number]): VariantRow => ({
  id: v.id,
  sku: v.sku,
  color: v.color ?? "",
  size: v.size ?? "",
  price: String(v.priceMnt),
  compareAt: v.compareAtMnt ? String(v.compareAtMnt) : "",
  stock: String(v.stock),
  threshold: String(v.lowStockThreshold),
});
const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/[\s,₮]/g, "")));

const STATUS_LABEL = { draft: "Ноорог", active: "Идэвхтэй", archived: "Архив" } as const;

function Field({ label, error, children, hint, htmlFor }: { label: string; error?: string; hint?: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * Demo "AI" description: a template from the fields already entered — no model is called
 * (E1: mock AI features carry a «Демо» badge).
 */
function demoDescription(p: { name: string; brand: string; highlights: string[]; specs: [string, string][] }) {
  const parts = [`${p.name}${p.brand ? ` — ${p.brand}` : ""} нь өдөр тутмын хэрэглээнд зориулсан, удаан эдэлгээтэй бүтээгдэхүүн.`];
  if (p.highlights.length) parts.push(`Онцлог: ${p.highlights.join(", ").toLowerCase()}.`);
  if (p.specs.length) parts.push(p.specs.map(([k, v]) => `${k}: ${v}`).join("; ") + ".");
  parts.push("Гэрийн орчинд дулаан, тав тухтай мэдрэмж нэмнэ.");
  return parts.join(" ");
}

export function ProductEditor({ initial, categories }: { initial: EditorProduct; categories: { id: number; name: string }[] }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [rows, setRows] = useState<VariantRow[]>(initial.variants.length ? initial.variants.map(toRow) : [{ sku: "", color: "", size: "", price: "", compareAt: "", stock: "0", threshold: "5" }]);
  const [slugTouched, setSlugTouched] = useState(!!initial.id);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, start] = useTransition();
  const set = <K extends keyof EditorProduct>(k: K, v: EditorProduct[K]) => {
    setP((x) => ({ ...x, [k]: v }));
    setDirty(true);
  };
  const setRow = (i: number, patch: Partial<VariantRow>) => {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    setDirty(true);
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = (status = p.status) =>
    start(async () => {
      const payload: ProductInput = {
        id: p.id,
        name: p.name,
        slug: p.slug,
        description: p.description,
        highlights: p.highlights.filter((h) => h.trim()),
        categoryId: p.categoryId ?? 0,
        brand: p.brand,
        tags: p.tags,
        specs: p.specs.filter(([k, v]) => k.trim() && v.trim()),
        colors: p.colors.filter((c) => c.name.trim()),
        status,
        deliveryZone: p.deliveryZone,
        seoTitle: p.seoTitle ?? "",
        seoDescription: p.seoDescription ?? "",
        variants: rows.map((r) => ({
          id: r.id,
          sku: r.sku,
          color: r.color,
          size: r.size,
          priceMnt: num(r.price),
          compareAtMnt: r.compareAt.trim() ? num(r.compareAt) : null,
          stock: num(r.stock),
          lowStockThreshold: num(r.threshold),
        })),
        media: p.media,
      };
      const r = await saveProductAction(payload);
      if (!r.ok) {
        setErrors(r.fields ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      setDirty(false);
      setP((x) => ({ ...x, status }));
      toast.success("Хадгалагдлаа.");
      if (!p.id) router.replace(`/admin/products/${r.id}`);
      else router.refresh();
    });

  const archive = () =>
    start(async () => {
      if (!p.id) return;
      const next = p.status === "archived" ? "draft" : "archived";
      const r = await setProductStatusAction(p.id, next);
      if (r.ok) {
        setP((x) => ({ ...x, status: next }));
        toast.success(next === "archived" ? "Архивлагдлаа — дэлгүүрт харагдахгүй." : "Архиваас гаргалаа (ноорог).");
      } else toast.error(r.error);
    });

  const seoTitle = p.seoTitle || `${p.name || "Барааны нэр"} · ${STORE_NAME}`;
  const seoDesc = p.seoDescription || p.description.slice(0, 160) || "Тайлбар энд харагдана.";

  return (
    <div className="space-y-6 pb-28">
      <Section title="Үндсэн мэдээлэл">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Нэр" error={errors.name} htmlFor="name">
            <Input
              id="name"
              value={p.name}
              maxLength={120}
              onChange={(e) => {
                set("name", e.target.value);
                if (!slugTouched) set("slug", slugify(e.target.value));
              }}
            />
          </Field>
          <Field label="Slug (URL)" error={errors.slug} hint={`/products/${p.slug || "…"}`} htmlFor="slug">
            <Input
              id="slug"
              value={p.slug}
              maxLength={80}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value.toLowerCase());
              }}
            />
          </Field>
          <Field label="Ангилал" error={errors.categoryId} htmlFor="category">
            <select
              id="category"
              value={p.categoryId ?? ""}
              onChange={(e) => set("categoryId", e.target.value ? Number(e.target.value) : null)}
              className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
            >
              <option value="">Сонгох…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Брэнд" error={errors.brand} htmlFor="brand">
            <Input id="brand" value={p.brand} maxLength={60} onChange={(e) => set("brand", e.target.value)} />
          </Field>
          <Field label="Хүргэлтийн бүс" htmlFor="zone" hint="Том тавилгыг зөвхөн Улаанбаатарт хүргэнэ (D4).">
            <select id="zone" value={p.deliveryZone} onChange={(e) => set("deliveryZone", e.target.value as EditorProduct["deliveryZone"])} className="h-9 w-full rounded-lg border bg-background px-2 text-sm">
              <option value="all">Бүх бүс</option>
              <option value="ulaanbaatar_only">Зөвхөн Улаанбаатар</option>
            </select>
          </Field>
          <Field label="Төлөв" htmlFor="status">
            <select id="status" value={p.status} onChange={(e) => set("status", e.target.value as EditorProduct["status"])} className="h-9 w-full rounded-lg border bg-background px-2 text-sm">
              <option value="draft">Ноорог</option>
              <option value="active">Идэвхтэй</option>
              <option value="archived">Архив</option>
            </select>
          </Field>
        </div>
      </Section>

      <Section
        title="Тайлбар"
        aside={
          <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => set("description", demoDescription(p))}>
            <SparklesIcon /> AI-аар бичих <span className="rounded-full bg-caramel/15 px-1.5 text-[10px] text-caramel">Демо</span>
          </Button>
        }
      >
        <Field label="Тайлбар" error={errors.description} htmlFor="description">
          <Textarea id="description" rows={5} value={p.description} maxLength={5000} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <div className="space-y-2">
          <Label>Онцлох шинж (8 хүртэл)</Label>
          {p.highlights.map((h, i) => (
            <div key={i} className="flex gap-2">
              <Input value={h} maxLength={120} onChange={(e) => set("highlights", p.highlights.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Онцлох шинж ${i + 1}`} />
              <Button type="button" variant="ghost" size="icon" onClick={() => set("highlights", p.highlights.filter((_, j) => j !== i))} aria-label="Устгах">
                <Trash2Icon />
              </Button>
            </div>
          ))}
          {p.highlights.length < 8 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => set("highlights", [...p.highlights, ""])}>
              <PlusIcon /> Нэмэх
            </Button>
          )}
        </div>
      </Section>

      <Section title="Зураг, видео">
        <MediaUploader items={p.media} onChange={(m) => set("media", m)} error={errors.media ?? Object.entries(errors).find(([k]) => k.startsWith("media."))?.[1]} />
      </Section>

      <Section
        title="Хувилбар (SKU)"
        aside={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            disabled={rows.length >= 50}
            onClick={() => {
              setRows((rs) => [...rs, { sku: "", color: "", size: "", price: rs.at(-1)?.price ?? "", compareAt: "", stock: "0", threshold: "5" }]);
              setDirty(true);
            }}
          >
            <PlusIcon /> Хувилбар нэмэх
          </Button>
        }
      >
        {(errors.variants || Object.keys(errors).some((k) => k.startsWith("variants."))) && (
          <p className="text-sm text-destructive">{errors.variants ?? Object.entries(errors).find(([k]) => k.startsWith("variants."))?.[1]}</p>
        )}
        {/* relative: the row's sr-only error (position:absolute) must be clipped by this scroller,
            otherwise it widens the page and mobile browsers zoom out. */}
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm" data-testid="variant-table">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 font-normal">SKU</th>
                <th className="pb-2 font-normal">Өнгө</th>
                <th className="pb-2 font-normal">Хэмжээ</th>
                <th className="pb-2 font-normal">Үнэ ₮</th>
                <th className="pb-2 font-normal">Хуучин үнэ ₮</th>
                <th className="pb-2 font-normal">Нөөц</th>
                <th className="pb-2 font-normal">Доод</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const err = (f: string) => errors[`variants.${i}.${f}`];
                const cell = (f: keyof VariantRow, w: string, extra?: React.ComponentProps<typeof Input>) => (
                  <td className="py-1 pr-2">
                    <Input
                      value={String(r[f] ?? "")}
                      onChange={(e) => setRow(i, { [f]: e.target.value })}
                      aria-invalid={!!err(f === "price" ? "priceMnt" : f === "compareAt" ? "compareAtMnt" : f === "threshold" ? "lowStockThreshold" : f)}
                      className={cn("h-8", w)}
                      {...extra}
                    />
                  </td>
                );
                const rowError = ["sku", "priceMnt", "compareAtMnt", "stock", "size", "lowStockThreshold"].map(err).find(Boolean);
                return (
                  <tr key={r.id ?? `new-${i}`} className="align-top">
                    {cell("sku", "w-36 font-mono uppercase", { "aria-label": `${i + 1}-р SKU` })}
                    {cell("color", "w-28", { "aria-label": `${i + 1}-р өнгө` })}
                    {cell("size", "w-20", { "aria-label": `${i + 1}-р хэмжээ` })}
                    {cell("price", "w-28", { inputMode: "numeric", "aria-label": `${i + 1}-р үнэ` })}
                    {cell("compareAt", "w-28", { inputMode: "numeric", "aria-label": `${i + 1}-р хуучин үнэ` })}
                    {cell("stock", "w-20", { inputMode: "numeric", "aria-label": `${i + 1}-р нөөц` })}
                    {cell("threshold", "w-16", { inputMode: "numeric", "aria-label": `${i + 1}-р доод хязгаар` })}
                    <td className="py-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={rows.length === 1}
                        onClick={() => {
                          setRows((rs) => rs.filter((_, j) => j !== i));
                          setDirty(true);
                        }}
                        aria-label="Хувилбар устгах"
                      >
                        <Trash2Icon />
                      </Button>
                      {rowError && <span className="sr-only">{rowError}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Устгасан хувилбар хэрэглэгчдийн сагснаас хасагдана; захиалгын түүх хадгалагдана.</p>
      </Section>

      <Section title="Шинж чанар">
        <div className="space-y-2">
          <Label>Үзүүлэлт</Label>
          {p.specs.map(([k, v], i) => (
            <div key={i} className="flex gap-2">
              <Input value={k} placeholder="Материал" maxLength={60} onChange={(e) => set("specs", p.specs.map((s, j) => (j === i ? [e.target.value, s[1]] : s)))} aria-label={`Үзүүлэлт ${i + 1} нэр`} />
              <Input value={v} placeholder="Хус мод" maxLength={200} onChange={(e) => set("specs", p.specs.map((s, j) => (j === i ? [s[0], e.target.value] : s)))} aria-label={`Үзүүлэлт ${i + 1} утга`} />
              <Button type="button" variant="ghost" size="icon" onClick={() => set("specs", p.specs.filter((_, j) => j !== i))} aria-label="Устгах">
                <Trash2Icon />
              </Button>
            </div>
          ))}
          {p.specs.length < 20 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => set("specs", [...p.specs, ["", ""]])}>
              <PlusIcon /> Үзүүлэлт нэмэх
            </Button>
          )}
        </div>
        <div className="space-y-2">
          <Label>Өнгөний сонголт</Label>
          {p.colors.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="color" value={c.hex} onChange={(e) => set("colors", p.colors.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)))} className="h-9 w-10 rounded border" aria-label={`${c.name || "Өнгө"} өнгөний код`} />
              <Input value={c.name} placeholder="Цөцгий" maxLength={40} onChange={(e) => set("colors", p.colors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} aria-label={`Өнгө ${i + 1} нэр`} />
              <Button type="button" variant="ghost" size="icon" onClick={() => set("colors", p.colors.filter((_, j) => j !== i))} aria-label="Устгах">
                <Trash2Icon />
              </Button>
            </div>
          ))}
          {p.colors.length < 12 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => set("colors", [...p.colors, { name: "", hex: "#d6c7b0" }])}>
              <PlusIcon /> Өнгө нэмэх
            </Button>
          )}
          <p className="text-xs text-muted-foreground">Өнгөний нэр хувилбарын «Өнгө» талбартай ижил байх ёстой.</p>
        </div>
        <Field label="Шошго (таслалаар)" htmlFor="tags">
          <Input
            id="tags"
            defaultValue={p.tags.join(", ")}
            onBlur={(e) =>
              set(
                "tags",
                e.target.value
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean)
                  .slice(0, 12),
              )
            }
          />
        </Field>
      </Section>

      <Section title="SEO">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`Гарчиг (${(p.seoTitle ?? "").length}/70)`} error={errors.seoTitle} htmlFor="seoTitle">
            <Input id="seoTitle" value={p.seoTitle ?? ""} maxLength={70} placeholder={seoTitle} onChange={(e) => set("seoTitle", e.target.value)} />
          </Field>
          <Field label={`Тайлбар (${(p.seoDescription ?? "").length}/160)`} error={errors.seoDescription} htmlFor="seoDescription">
            <Textarea id="seoDescription" rows={2} value={p.seoDescription ?? ""} maxLength={160} onChange={(e) => set("seoDescription", e.target.value)} />
          </Field>
        </div>
        <div className="max-w-xl space-y-0.5 rounded-xl border bg-background p-4" aria-label="Хайлтын үр дүнгийн урьдчилсан харагдац">
          <p className="truncate text-xs text-muted-foreground">maison.mn › products › {p.slug || "…"}</p>
          <p className="truncate text-lg text-[#1a0dab]">{seoTitle}</p>
          <p className="line-clamp-2 text-sm text-muted-foreground">{seoDesc}</p>
        </div>
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur lg:left-60">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <span className="text-sm text-muted-foreground">
            {STATUS_LABEL[p.status]}
            {dirty && <span className="ml-2 text-amber-700">· хадгалаагүй өөрчлөлттэй</span>}
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            {p.id && (
              <>
                <Link href={`/products/${initial.slug}`} target="_blank" className={cn(buttonVariants({ variant: "ghost" }), "rounded-full")}>
                  <ExternalLinkIcon /> Дэлгүүрт харах
                </Link>
                <Button type="button" variant="outline" className="rounded-full" disabled={saving} onClick={archive}>
                  <ArchiveIcon /> {p.status === "archived" ? "Архиваас гаргах" : "Архивлах"}
                </Button>
              </>
            )}
            <Button type="button" className="rounded-full" disabled={saving} onClick={() => save()} data-testid="product-save">
              {saving ? "Хадгалж байна…" : "Хадгалах"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
