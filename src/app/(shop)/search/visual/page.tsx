import type { Metadata } from "next";
import { Suspense } from "react";
import { VisualSearch } from "@/components/shop/visual-search";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { getActiveCatalog } from "@/server/catalog";

export const metadata: Metadata = {
  title: "Зургаар хайх",
  description: "Зураг оруулаад төстэй бараа олоорой (демо).",
};

async function VisualSearchLoader() {
  const catalog = await getActiveCatalog();
  return <VisualSearch catalog={catalog.slice(0, 48)} />;
}

export default function VisualSearchPage() {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-10 px-4 py-12 sm:px-6">
      <div className="max-w-2xl space-y-3">
        <div className="flex items-center gap-3">
          <h1 className="text-5xl italic">Зургаар хайх</h1>
          <Badge variant="secondary">Демо</Badge>
        </div>
        <p className="text-muted-foreground">Таалагдсан өрөө, эд зүйлийн зургаа оруулаарай — бид төстэй бараа санал болгоно.</p>
        <p className="text-xs text-muted-foreground">
          Энэ бол жишээ функц: зургийг сервер рүү илгээхгүй, жинхэнээр шинжлэхгүй. Үр дүн нь урьдчилан бэлдсэн жишээ.
        </p>
      </div>
      <Suspense
        fallback={
          <div className="grid gap-6 lg:grid-cols-2">
            <Skeleton className="aspect-4/3 rounded-2xl" />
            <Skeleton className="h-40 rounded-2xl" />
          </div>
        }
      >
        <VisualSearchLoader />
      </Suspense>
    </main>
  );
}
