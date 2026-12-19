"use client";

import { MinusIcon, PlayIcon, PlusIcon, SparklesIcon } from "lucide-react";
import Image from "next/image";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { CatalogProduct } from "@/lib/catalog-types";
import { formatMnt } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CompareToggle } from "./compare-tray";
import { Price } from "./price";
import { hlsUrlFor } from "@/lib/imagekit";
import { ProductVideo } from "./product-video";
import { useStylist } from "@/components/stylist/stylist-provider";
import { useShopActions } from "./shop-provider";
import { Stars } from "./stars";
import { WishlistButton } from "./wishlist-button";

/** Gallery + purchase panel share the selected colour (colour switch swaps the main image). */
export function ProductView({ product, children }: { product: CatalogProduct; children?: ReactNode }) {
  const firstColor = product.colors.find((c) => product.variants.some((v) => v.color === c.name && v.stock > 0))?.name ?? product.colors[0]?.name ?? null;
  const [color, setColor] = useState<string | null>(firstColor);
  const [size, setSize] = useState<string | null>(null);
  const [sizeError, setSizeError] = useState(false);
  const [qty, setQty] = useState(1);
  const shop = useShopActions();
  const stylist = useStylist();
  const needsSize = product.sizes.length > 0;

  const slides = useMemo(() => {
    const imgs = product.images.map((m) => ({ kind: "image" as const, url: m.url, alt: m.alt || product.name }));
    return product.video ? [...imgs, { kind: "video" as const, url: product.video.url, alt: product.video.alt || product.name }] : imgs;
  }, [product]);
  const [slide, setSlide] = useState(0);
  const colorImage = product.colors.find((c) => c.name === color)?.image;
  const main = colorImage && slide === 0 ? { kind: "image" as const, url: colorImage, alt: `${product.name} — ${color}` } : slides[slide];

  const variant =
    product.variants.find((v) => (v.color ?? null) === (product.colors.length ? color : null) && (needsSize ? v.size === size : true)) ?? null;
  const price = variant?.priceMnt ?? product.minPriceMnt;
  const compareAt = variant ? variant.compareAtMnt : product.compareAtMnt;
  const maxQty = Math.min(variant?.stock ?? 99, 99);
  const lowStock = variant && variant.stock > 0 && variant.stock <= variant.lowStockThreshold;

  const stockFor = (s: string) => product.variants.find((v) => v.size === s && (v.color ?? null) === (product.colors.length ? color : null))?.stock ?? 0;

  function addToBag() {
    if (needsSize && !size) {
      setSizeError(true);
      return;
    }
    if (!variant || variant.stock <= 0) {
      toast.error("Энэ сонголт дууссан байна.");
      return;
    }
    shop.add(
      {
        variantId: variant.id,
        productId: product.id,
        slug: product.slug,
        name: product.name,
        categorySlug: product.categorySlug,
        color: variant.color,
        size: variant.size,
        sku: variant.sku,
        image: colorImage ?? product.images[0]?.url ?? null,
        priceMnt: variant.priceMnt,
        compareAtMnt: variant.compareAtMnt,
        stock: variant.stock,
        qty,
        deliveryZone: product.deliveryZone,
      },
      { openDrawer: true },
    );
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
      {/* Gallery */}
      <div className="flex flex-col-reverse gap-4 sm:flex-row">
        {slides.length > 1 && (
          <div className="flex gap-3 sm:flex-col" role="tablist" aria-label="Зураг">
            {slides.map((s, i) => (
              <button
                key={s.url + i}
                role="tab"
                aria-selected={slide === i}
                aria-label={s.kind === "video" ? "Видео" : `Зураг ${i + 1}`}
                onClick={() => setSlide(i)}
                className={cn("relative aspect-4/5 w-16 overflow-hidden rounded-xl border-2 bg-secondary", slide === i ? "border-primary" : "border-transparent")}
              >
                {s.kind === "image" ? (
                  <Image src={s.url} alt="" fill sizes="64px" className="object-cover" />
                ) : (
                  <PlayIcon className="absolute inset-0 m-auto size-5" />
                )}
              </button>
            ))}
          </div>
        )}
        <div className="relative aspect-4/5 flex-1 overflow-hidden rounded-2xl bg-secondary">
          {main?.kind === "video" ? (
            <ProductVideo hlsSrc={hlsUrlFor(main.url)} mp4Src={main.url} label={main.alt} poster={product.images[0]?.url} />
          ) : main ? (
            <Image src={main.url} alt={main.alt} fill priority sizes="(min-width: 1024px) 55vw, 100vw" className="object-cover" />
          ) : null}
        </div>
      </div>

      {/* Purchase panel */}
      <div className="space-y-7 lg:sticky lg:top-24 lg:self-start">
        <div className="space-y-3">
          <p className="text-xs tracking-wide text-muted-foreground uppercase">{product.categoryName}</p>
          <h1 className="text-4xl leading-tight italic md:text-5xl">{product.name}</h1>
          {product.ratingCount > 0 && (
            <a href="#reviews" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Stars value={product.ratingAvg} /> {product.ratingAvg.toFixed(1)} · {product.ratingCount} сэтгэгдэл
            </a>
          )}
          <Price amount={price} compareAt={compareAt} className="text-xl" />
        </div>

        {product.colors.length > 0 && (
          <fieldset className="space-y-3">
            <legend className="text-sm">
              Өнгө: <span className="text-muted-foreground">{color}</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {product.colors.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  aria-pressed={color === c.name}
                  aria-label={c.name}
                  title={c.name}
                  onClick={() => {
                    setColor(c.name);
                    setSlide(0);
                    setQty(1);
                  }}
                  className={cn("size-9 rounded-full border-2 p-0.5", color === c.name ? "border-primary" : "border-transparent")}
                >
                  <span className="block size-full rounded-full border" style={{ backgroundColor: c.hex }} />
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {needsSize && (
          <fieldset className="space-y-3" aria-describedby={sizeError ? "size-error" : undefined}>
            <legend className="text-sm">Хэмжээ</legend>
            <div className="flex flex-wrap gap-2">
              {product.sizes.map((s) => {
                const out = stockFor(s) <= 0;
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={out}
                    aria-pressed={size === s}
                    onClick={() => {
                      setSize(s);
                      setSizeError(false);
                      setQty(1);
                    }}
                    className={cn(
                      "min-w-12 rounded-full border px-4 py-2 text-sm",
                      size === s ? "border-primary bg-primary text-primary-foreground" : "hover:border-foreground",
                      out && "cursor-not-allowed text-muted-foreground line-through opacity-60 hover:border-border",
                    )}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            {sizeError && (
              <p id="size-error" role="alert" className="text-sm text-destructive">
                Хэмжээгээ сонгоно уу.
              </p>
            )}
          </fieldset>
        )}

        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center rounded-full border" role="group" aria-label="Тоо ширхэг">
              <Button variant="ghost" size="icon" className="rounded-full" aria-label="Хасах" disabled={qty <= 1} onClick={() => setQty((q) => q - 1)}>
                <MinusIcon />
              </Button>
              <span className="w-8 text-center tabular-nums" aria-live="polite">
                {qty}
              </span>
              <Button variant="ghost" size="icon" className="rounded-full" aria-label="Нэмэх" disabled={qty >= maxQty} onClick={() => setQty((q) => q + 1)}>
                <PlusIcon />
              </Button>
            </div>
            <Button className="h-11 flex-1 rounded-full" disabled={!product.inStock || (variant != null && variant.stock <= 0)} onClick={addToBag}>
              {product.inStock ? `Сагсанд нэмэх · ${formatMnt(price * qty)}` : "Дууссан"}
            </Button>
          </div>
          {lowStock && <p className="text-sm text-caramel">Цөөн үлдсэн: {variant.stock} ширхэг</p>}
          <div className="flex flex-wrap gap-2">
            <WishlistButton productId={product.id} />
            <CompareToggle item={{ id: product.id, slug: product.slug, name: product.name, image: product.images[0]?.url ?? null }} />
            <Button variant="outline" className="rounded-full" onClick={() => stylist.open(`«${product.name}»-ийг юутай хослуулбал гоё вэ?`)}>
              <SparklesIcon /> Стилистээс асуух
            </Button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
