import { GiftIcon, LeafIcon, ShieldCheckIcon, SparklesIcon, TruckIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { HeroScroll } from "@/components/shop/hero-scroll";
import { Price } from "@/components/shop/price";
import { ProductCard } from "@/components/shop/product-card";
import { Stars } from "@/components/shop/stars";
import { Button } from "@/components/ui/button";
import { FREE_SHIPPING_THRESHOLD_MNT, GIFT_THRESHOLD_MNT, STORE_TAGLINE } from "@/lib/constants";
import { SHOW_SAMPLE_CONTENT } from "@/lib/flags";
import { formatMnt } from "@/lib/money";
import { getActiveCatalog, getCategories } from "@/server/catalog";

const BENEFITS = [
  { icon: TruckIcon, title: "Үнэгүй хүргэлт", text: `${formatMnt(FREE_SHIPPING_THRESHOLD_MNT)}-өөс дээш` },
  { icon: ShieldCheckIcon, title: "Аюулгүй төлбөр", text: "QPay-ээр, банкны аппаасаа" },
  { icon: LeafIcon, title: "Байгалийн материал", text: "Ноос, мод, шавар, маалинга" },
  { icon: GiftIcon, title: "Бэлгийн савалгаа", text: "Захиалга бүрд" },
];

// Sample testimonials from the reference design — shown outside production only (E2).
const SAMPLE_TESTIMONIALS = [
  { quote: "Ноолууран малгай маань өвлийн хамгийн дуртай зүйл болсон.", name: "Сарнай Д." },
  { quote: "Ваарны өнгө зурган дээрхээс ч илүү гоё. Савалгаа нь бэлэг шиг.", name: "Номин Э." },
  { quote: "Хүргэлт хурдан, сандал маань өрөөг бүхэлд нь өөрчилсөн.", name: "Тэмүүлэн Г." },
];

export default async function HomePage() {
  const [catalog, categories] = await Promise.all([getActiveCatalog(), getCategories()]);
  const featured = catalog.filter((p) => p.inStock).slice(0, 4);
  const roomPick = catalog.find((p) => p.slug === "pleated-linen-table-lamp") ?? catalog[0];
  const giftCount = catalog.filter((p) => p.minPriceMnt <= GIFT_THRESHOLD_MNT).length;

  return (
    <main>
      {/* 1–2. Hero (day → night) with benefits overlay */}
      <HeroScroll
        scene={
          <>
            {/* Demo stock photo (public/placeholders/photos/CREDITS.md) — replace before launch. */}
            <div className="absolute inset-0">
              <Image src="/placeholders/photos/hero-living.jpg" alt="" fill priority sizes="100vw" aria-hidden className="object-cover object-[70%_50%]" />
            </div>
            {/* Light scrim behind the headline so dark text stays readable over the photo. */}
            <div aria-hidden className="absolute inset-0 bg-linear-to-r from-background/80 via-background/40 to-transparent" />
          </>
        }
      >
        <div className="mx-auto flex h-full max-w-7xl flex-col justify-between px-6 pt-16 pb-6">
          <div className="max-w-2xl space-y-6">
            <h1 className="text-5xl leading-[1.05] italic md:text-7xl">{STORE_TAGLINE}</h1>
            <p className="max-w-md text-lg opacity-80">Удаан эдэлгээтэй, байгалийн материалтай эд зүйлсээр гэрээ дулаацуул.</p>
            <div className="flex flex-wrap gap-3">
              <Button
                className="h-11 rounded-full px-6 group-data-[night=true]/hero:bg-[oklch(0.95_0.012_75)] group-data-[night=true]/hero:text-primary"
                render={<Link href="/products" />}
              >
                Бүх бараа
              </Button>
              <Button
                variant="outline"
                className="h-11 rounded-full bg-transparent px-6 group-data-[night=true]/hero:border-[oklch(0.95_0.012_75/40%)] group-data-[night=true]/hero:text-inherit"
                render={<Link href="/products?sort=newest" />}
              >
                Шинэ ирсэн
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            {roomPick && (
              <Link
                href={`/products/${roomPick.slug}`}
                className="ml-auto flex w-64 items-center gap-3 rounded-2xl bg-card/90 p-3 text-foreground shadow-lg backdrop-blur"
              >
                <span className="relative aspect-4/5 w-14 shrink-0 overflow-hidden rounded-xl bg-secondary">
                  {roomPick.images[0] && <Image src={roomPick.images[0].url} alt="" fill sizes="56px" className="object-cover" />}
                </span>
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-xs text-muted-foreground">Энэ өрөөнд</span>
                  <span className="block truncate text-sm">{roomPick.name}</span>
                  <Price amount={roomPick.minPriceMnt} className="text-xs" />
                </span>
              </Link>
            )}
            <ul className="grid grid-cols-2 gap-3 rounded-2xl bg-card/85 p-4 text-foreground backdrop-blur md:grid-cols-4">
              {BENEFITS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex items-start gap-3">
                  <Icon className="mt-0.5 size-5 shrink-0 text-caramel" aria-hidden />
                  <span>
                    <span className="block text-sm">{title}</span>
                    <span className="block text-xs text-muted-foreground">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </HeroScroll>

      <div className="mx-auto max-w-7xl space-y-28 px-4 pt-24 sm:px-6">
        {/* 3. Categories */}
        <section className="space-y-8" aria-labelledby="cat-title">
          <h2 id="cat-title" className="text-4xl italic">
            Ангиллаар
          </h2>
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link href={`/categories/${c.slug}`} className="group block space-y-3">
                  <span className="relative block aspect-4/5 overflow-hidden rounded-2xl bg-secondary">
                    {c.imageUrl && (
                      <Image src={c.imageUrl} alt="" fill sizes="(min-width: 1024px) 16vw, 45vw" className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
                    )}
                  </span>
                  <span className="block text-sm">
                    {c.name} <span className="text-muted-foreground">· {c.productCount}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* 4. Featured */}
        <section className="space-y-8" aria-labelledby="featured-title">
          <div className="flex items-end justify-between gap-4">
            <h2 id="featured-title" className="text-4xl italic">
              Онцлох
            </h2>
            <Link href="/products" className="text-sm underline underline-offset-4">
              Бүгдийг үзэх
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 md:grid-cols-4">
            {featured.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>

        {/* 5. Gift edit */}
        <section className="grid overflow-hidden rounded-2xl bg-secondary md:grid-cols-2" aria-labelledby="gift-title">
          <div className="space-y-5 p-10 md:p-14">
            <p className="text-xs tracking-widest text-muted-foreground uppercase">Бэлгийн сонголт</p>
            <h2 id="gift-title" className="text-4xl italic md:text-5xl">
              {formatMnt(GIFT_THRESHOLD_MNT)}-өөс доош
            </h2>
            <p className="max-w-sm text-muted-foreground">Ваар, аяга, ноолууран малгай — бэлэглэхэд бэлэн {giftCount} бараа.</p>
            <Button className="h-11 rounded-full px-6" render={<Link href={`/products?maxPrice=${GIFT_THRESHOLD_MNT}`} />}>
              Бэлэг сонгох
            </Button>
          </div>
          <div className="relative min-h-64">
            <Image src="/placeholders/photos/speckled-mug-set-1.jpg" alt="" fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
          </div>
        </section>

        {/* 6. AI stylist teaser (static preview) */}
        <section className="grid items-center gap-12 md:grid-cols-2" aria-labelledby="stylist-title">
          <div className="space-y-5">
            <p className="flex items-center gap-2 text-xs tracking-widest text-muted-foreground uppercase">
              <SparklesIcon className="size-4 text-caramel" /> AI стилист
            </p>
            <h2 id="stylist-title" className="text-4xl italic md:text-5xl">
              Өрөөндөө тохирохыг асуу
            </h2>
            <p className="max-w-md text-muted-foreground">
              Өрөөгөө тайлбарлаад зөвлөгөө ав. Стилист манай бараанаас санал болгоно, захиалгын төлөвийг ч хэлж өгнө.
            </p>
            <Button variant="outline" className="h-11 rounded-full px-6" render={<Link href="/?stylist=1" scroll={false} />}>
              Стилисттэй ярилцах
            </Button>
          </div>
          <div className="space-y-3 rounded-2xl border bg-card p-6" aria-label="Жишээ яриа">
            <p className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground">
              Унтлагын өрөөндөө дулаахан гэрэл хайж байна.
            </p>
            <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-md bg-secondary px-4 py-2.5 text-sm">
              Нугалаастай маалинган ширээний гэрэл тохирно — зөөлөн, дулаан гэрэл тусгадаг. Хажууд нь вафли хээтэй хучлага сайхан зохицно.
            </p>
            <div className="flex gap-1.5 px-2 py-1" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-1.5 animate-bounce rounded-full bg-muted-foreground motion-reduce:animate-none" style={{ animationDelay: `${i * 150}ms` }} />
              ))}
            </div>
          </div>
        </section>

        {/* 7. Testimonials — sample content, hidden in production */}
        {SHOW_SAMPLE_CONTENT && (
          <section className="space-y-8" aria-labelledby="testimonials-title">
            <div className="space-y-2">
              <h2 id="testimonials-title" className="text-4xl italic">
                Худалдан авагчид
              </h2>
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Stars value={4.9} /> 4.9 дундаж · 2,300+ сэтгэгдэл
                <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">жишээ контент</span>
              </p>
            </div>
            <ul className="grid gap-4 md:grid-cols-3">
              {SAMPLE_TESTIMONIALS.map((t) => (
                <li key={t.name} className="space-y-4 rounded-2xl border bg-card p-6">
                  <Stars value={5} />
                  <blockquote className="font-heading text-lg italic">«{t.quote}»</blockquote>
                  <p className="text-xs text-muted-foreground">{t.name}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
