import { SHOW_SAMPLE_CONTENT } from "@/lib/flags";
import { getProductReviews } from "@/server/catalog";
import { Stars } from "./stars";

const dateFmt = new Intl.DateTimeFormat("mn-MN", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Ulaanbaatar" });

export async function ProductReviews({ productId }: { productId: number }) {
  const r = await getProductReviews(productId);
  return (
    <section id="reviews" className="grid gap-12 lg:grid-cols-[20rem_1fr]" aria-labelledby="reviews-title">
      <div className="space-y-6">
        <h2 id="reviews-title" className="text-3xl italic">
          Сэтгэгдэл
        </h2>
        {r.count > 0 ? (
          <>
            <div className="flex items-end gap-3">
              <span className="font-heading text-5xl">{r.average.toFixed(1)}</span>
              <div className="space-y-1 pb-1.5">
                <Stars value={r.average} size="size-4" />
                <p className="text-xs text-muted-foreground">{r.count} сэтгэгдэл</p>
              </div>
            </div>
            <ul className="space-y-2" aria-label="Одны хуваарилалт">
              {([5, 4, 3, 2, 1] as const).map((n) => {
                const c = r.distribution[n];
                return (
                  <li key={n} className="flex items-center gap-3 text-xs">
                    <span className="w-6 tabular-nums">{n}★</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-caramel" style={{ width: `${(c / r.count) * 100}%` }} />
                    </span>
                    <span className="w-6 text-right text-muted-foreground tabular-nums">{c}</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Одоогоор сэтгэгдэл алга. Худалдан авсны дараа сэтгэгдэл үлдээх боломжтой.</p>
        )}
      </div>

      <div className="space-y-8">
        {/* Hard-coded "AI review summary" from the reference repo — sample only, hidden in production (E2). */}
        {SHOW_SAMPLE_CONTENT && r.count > 0 && (
          <div className="rounded-2xl border bg-card p-6">
            <p className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-full bg-secondary px-2 py-0.5">Демо</span> Сэтгэгдлүүдийн товчлол
            </p>
            <p className="text-sm">
              Худалдан авагчид материалын чанар, савалгааг онцолсон. Цөөн хэдэн хүн өнгө нь дэлгэцээс бага зэрэг өөр харагдсан гэжээ.
            </p>
          </div>
        )}
        <ul className="divide-y">
          {r.items.map((x) => (
            <li key={x.id} className="space-y-2 py-6 first:pt-0">
              <div className="flex items-center justify-between gap-4">
                <Stars value={x.rating} />
                <time className="text-xs text-muted-foreground" dateTime={x.createdAt}>
                  {dateFmt.format(new Date(x.createdAt))}
                </time>
              </div>
              {x.title && <p className="font-medium">{x.title}</p>}
              {x.body && <p className="text-sm text-muted-foreground">{x.body}</p>}
              <p className="text-xs text-muted-foreground">
                {x.authorName}
                {x.isSample && " · жишээ сэтгэгдэл"}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
