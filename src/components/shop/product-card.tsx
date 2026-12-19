import Image from "next/image";
import Link from "next/link";
import type { CatalogProduct } from "@/lib/catalog-types";
import { Price } from "./price";
import { Stars } from "./stars";

export function ProductCard({ product, priority = false }: { product: CatalogProduct; priority?: boolean }) {
  const [first, second] = product.images;
  const multiplePrices = product.maxPriceMnt !== product.minPriceMnt;
  return (
    <article className="group relative flex flex-col gap-3">
      <Link href={`/products/${product.slug}`} className="relative block aspect-4/5 overflow-hidden rounded-2xl bg-secondary">
        {first && (
          <Image
            src={first.url}
            alt={first.alt || product.name}
            fill
            priority={priority}
            sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
            className="object-cover transition-opacity duration-500 group-hover:opacity-0 motion-reduce:transition-none"
            style={second ? undefined : { opacity: 1 }}
          />
        )}
        {second && (
          <Image src={second.url} alt="" fill aria-hidden sizes="(min-width: 1024px) 30vw, 45vw" className="object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
        )}
        {!product.inStock && (
          <span className="absolute top-3 left-3 rounded-full bg-background/90 px-3 py-1 text-xs">Дууссан</span>
        )}
        {product.compareAtMnt != null && product.inStock && (
          <span className="absolute top-3 left-3 rounded-full bg-caramel px-3 py-1 text-xs text-primary-foreground">Хямдрал</span>
        )}
      </Link>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs tracking-wide text-muted-foreground uppercase">{product.categoryName}</p>
          <h3 className="truncate font-sans text-base">
            <Link href={`/products/${product.slug}`} className="after:absolute after:inset-0 after:content-['']">
              {product.name}
            </Link>
          </h3>
          {product.ratingCount > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Stars value={product.ratingAvg} /> {product.ratingAvg.toFixed(1)} ({product.ratingCount})
            </p>
          )}
        </div>
        <Price amount={product.minPriceMnt} compareAt={product.compareAtMnt} from={multiplePrices} className="shrink-0 text-sm" />
      </div>
      {product.colors.length > 1 && (
        <div className="flex gap-1.5" aria-label="Өнгө">
          {product.colors.map((c) => (
            <span key={c.name} title={c.name} className="size-3.5 rounded-full border" style={{ backgroundColor: c.hex }} />
          ))}
        </div>
      )}
    </article>
  );
}
