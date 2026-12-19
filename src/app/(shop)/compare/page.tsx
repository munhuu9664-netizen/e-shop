import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { CompareFromStore, CompareRemove } from "@/components/shop/compare-client";
import { Price } from "@/components/shop/price";
import { Stars } from "@/components/shop/stars";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { COMPARE_MAX, COMPARE_MIN } from "@/lib/cart-limits";
import type { CatalogProduct } from "@/lib/catalog-types";
import { formatMnt } from "@/lib/money";
import { getActiveCatalog } from "@/server/catalog";

export const metadata: Metadata = { title: "Харьцуулах", robots: { index: false } };

/** Rule-based stand-in for the AI comparison (E1: stays a labelled demo). */
function demoSummary(ps: CatalogProduct[]): string[] {
  const out: string[] = [];
  const cheapest = [...ps].sort((a, b) => a.minPriceMnt - b.minPriceMnt)[0];
  const priciest = [...ps].sort((a, b) => b.minPriceMnt - a.minPriceMnt)[0];
  out.push(`${cheapest.name} хамгийн хямд (${formatMnt(cheapest.minPriceMnt)}); ${priciest.name}-аас ${formatMnt(priciest.minPriceMnt - cheapest.minPriceMnt)}-өөр бага.`);
  const rated = ps.filter((p) => p.ratingCount > 0).sort((a, b) => b.ratingAvg - a.ratingAvg);
  if (rated.length) out.push(`Хамгийн өндөр үнэлгээтэй нь ${rated[0].name} (${rated[0].ratingAvg.toFixed(1)}/5, ${rated[0].ratingCount} сэтгэгдэл).`);
  const ub = ps.filter((p) => p.deliveryZone === "ulaanbaatar_only");
  if (ub.length) out.push(`${ub.map((p) => p.name).join(", ")} зөвхөн Улаанбаатарт хүргэгдэнэ.`);
  const out_ = ps.filter((p) => !p.inStock);
  if (out_.length) out.push(`${out_.map((p) => p.name).join(", ")} одоогоор дууссан.`);
  const cats = new Set(ps.map((p) => p.categoryName));
  if (cats.size > 1) out.push("Өөр өөр ангиллын бараа тул хэрэглээнийхээ зорилгоор сонгоорой.");
  return out;
}

async function CompareTable({ searchParams }: { searchParams: PageProps<"/compare">["searchParams"] }) {
  const raw = (await searchParams).p;
  const slugs = [...new Set((typeof raw === "string" ? raw : "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, COMPARE_MAX);
  const catalog = await getActiveCatalog();
  const products = slugs.map((s) => catalog.find((p) => p.slug === s)).filter((p) => p !== undefined);
  if (products.length < COMPARE_MIN) return <CompareFromStore />;

  const specKeys = [...new Set(products.flatMap((p) => p.specs.map(([k]) => k)))];
  const shownSlugs = products.map((p) => p.slug);
  const rows: { label: string; cell: (p: CatalogProduct) => React.ReactNode }[] = [
    { label: "Үнэ", cell: (p) => <Price amount={p.minPriceMnt} compareAt={p.compareAtMnt} from={p.maxPriceMnt !== p.minPriceMnt} /> },
    {
      label: "Үнэлгээ",
      cell: (p) =>
        p.ratingCount > 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <Stars value={p.ratingAvg} /> {p.ratingAvg.toFixed(1)} ({p.ratingCount})
          </span>
        ) : (
          "—"
        ),
    },
    { label: "Ангилал", cell: (p) => p.categoryName },
    { label: "Өнгө", cell: (p) => p.colors.map((c) => c.name).join(", ") || "—" },
    { label: "Хэмжээ", cell: (p) => p.sizes.join(", ") || "—" },
    { label: "Нөөц", cell: (p) => (p.inStock ? "Байгаа" : "Дууссан") },
    { label: "Хүргэлт", cell: (p) => (p.deliveryZone === "ulaanbaatar_only" ? "Зөвхөн Улаанбаатар" : "УБ ба аймгийн төв") },
    ...specKeys.map((k) => ({ label: k, cell: (p: CatalogProduct) => p.specs.find(([sk]) => sk === k)?.[1] ?? "—" })),
  ];

  return (
    <div className="space-y-10">
      <section className="space-y-3 rounded-2xl border bg-card p-6" aria-labelledby="summary-title">
        <div className="flex items-center gap-2">
          <h2 id="summary-title" className="text-2xl italic">
            Товч дүгнэлт
          </h2>
          <Badge variant="secondary">Демо</Badge>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {demoSummary(products).map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">Энэ бол дүрэмд суурилсан жишээ дүгнэлт; AI ашиглаагүй.</p>
      </section>

      <div className="overflow-x-auto">
        <table className="w-full min-w-xl table-fixed border-collapse text-sm">
          <caption className="sr-only">Барааны харьцуулалт</caption>
          <thead>
            <tr>
              <td className="w-32" />
              {products.map((p) => (
                <th key={p.id} scope="col" className="p-3 text-left align-top font-normal">
                  <div className="relative mb-3 aspect-4/5 max-w-44 overflow-hidden rounded-xl bg-secondary">
                    {p.images[0] && <Image src={p.images[0].url} alt="" fill sizes="240px" className="object-cover" />}
                  </div>
                  <div className="flex items-start justify-between gap-1">
                    <Link href={`/products/${p.slug}`} className="font-medium hover:underline">
                      {p.name}
                    </Link>
                    <CompareRemove id={p.id} slug={p.slug} name={p.name} slugs={shownSlugs} />
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t">
                <th scope="row" className="p-3 text-left align-top font-normal text-muted-foreground">
                  {r.label}
                </th>
                {products.map((p) => (
                  <td key={p.id} className="p-3 align-top">
                    {r.cell(p)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ComparePage({ searchParams }: PageProps<"/compare">) {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <h1 className="text-4xl italic md:text-5xl">Харьцуулах</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
        <CompareTable searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
