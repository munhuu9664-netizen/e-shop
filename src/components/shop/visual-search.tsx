"use client";

import { ImageUpIcon, RotateCcwIcon, ScanSearchIcon } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { CatalogProduct } from "@/lib/catalog-types";
import { cn } from "@/lib/utils";
import { ProductCard } from "./product-card";

/**
 * Visual search — a labelled demo (E1): the photo is never uploaded or analysed. Each sample
 * has prepared results; an uploaded photo gets a fixed pick derived from its name and size.
 */
type Sample = { key: string; label: string; image: string; traits: string[]; matches: [slug: string, score: number][] };

const SAMPLES: Sample[] = [
  {
    key: "living",
    label: "Зочны өрөө",
    image: "/placeholders/photos/hero-living.jpg",
    traits: ["Букле даавуу", "Цайвар өнгө", "Хатаасан ургамал", "Минимал хэв маяг"],
    matches: [
      ["cove-boucle-lounge-chair", 94],
      ["waffle-wool-throw", 81],
      ["dune-stoneware-vase", 76],
      ["pleated-linen-table-lamp", 68],
    ],
  },
  {
    key: "vase",
    label: "Ваар",
    image: "/placeholders/photos/dune-stoneware-vase-2.jpg",
    traits: ["Керамик", "Элсэн шаргал", "Гар хийц", "Барзгар гадаргуу"],
    matches: [
      ["dune-stoneware-vase", 96],
      ["terra-vase-trio", 88],
      ["speckled-mug-set", 72],
    ],
  },
  {
    key: "knit",
    label: "Сүлжмэл",
    image: "/placeholders/photos/merino-crew-sweater-2.jpg",
    traits: ["Ноосон сүлжмэл", "Саарал", "Бүдүүн хээ"],
    matches: [
      ["merino-crew-sweater", 93],
      ["cable-knit-cardigan", 87],
      ["cashmere-rib-beanie", 74],
      ["waffle-wool-throw", 65],
    ],
  },
];

const UPLOAD_TRAITS = ["Дулаан өнгө", "Байгалийн материал", "Энгийн хэлбэр"];
const SCAN_MS = 1800;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

type Result = { traits: string[]; items: { product: CatalogProduct; score: number }[] };

function pickForUpload(file: File, catalog: CatalogProduct[]): Result {
  let h = file.size;
  for (const ch of file.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pool = catalog.filter((p) => p.inStock);
  const items: Result["items"] = [];
  for (let i = 0; i < Math.min(4, pool.length); i++) {
    const p = pool.splice((h + i * 7) % pool.length, 1)[0];
    items.push({ product: p, score: 89 - i * 6 - (h % 5) });
  }
  return { traits: UPLOAD_TRAITS, items };
}

export function VisualSearch({ catalog }: { catalog: CatalogProduct[] }) {
  const [image, setImage] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const objectUrl = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );

  function scan(src: string, compute: () => Result) {
    if (timer.current) clearTimeout(timer.current);
    setImage(src);
    setResult(null);
    setError(null);
    setScanning(true);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timer.current = setTimeout(() => {
      setResult(compute());
      setScanning(false);
    }, reduce ? 300 : SCAN_MS);
  }

  function pickSample(s: Sample) {
    const bySlug = new Map(catalog.map((p) => [p.slug, p]));
    scan(s.image, () => ({
      traits: s.traits,
      items: s.matches.flatMap(([slug, score]) => {
        const product = bySlug.get(slug);
        return product ? [{ product, score }] : [];
      }),
    }));
  }

  function pickFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Зөвхөн зураг (JPG, PNG, WebP) оруулна уу.");
    if (file.size > MAX_UPLOAD_BYTES) return setError("Зураг 10MB-аас ихгүй байх ёстой.");
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = URL.createObjectURL(file);
    scan(objectUrl.current, () => pickForUpload(file, catalog));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragOver(false);
    pickFile(e.dataTransfer.files[0]);
  }

  function reset() {
    if (timer.current) clearTimeout(timer.current);
    setImage(null);
    setResult(null);
    setScanning(false);
    setError(null);
  }

  return (
    <div className="space-y-10">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={cn(
            "relative flex aspect-4/3 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-card p-6 text-center transition-colors",
            dragOver && "border-primary bg-secondary",
          )}
          data-testid="visual-drop"
        >
          {image ? (
            <>
              {/* Object URLs and local samples: plain img, nothing is sent to the image optimiser. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="Хайж буй зураг" className="absolute inset-0 size-full object-cover" />
              {scanning && (
                <div className="absolute inset-0 bg-background/20" role="status" aria-label="Зургийг шинжилж байна">
                  <div className="absolute inset-x-0 h-1/3 animate-[visual-scan_1.6s_ease-in-out_infinite] bg-linear-to-b from-transparent via-caramel/40 to-transparent motion-reduce:hidden" />
                  <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-background/90 px-3 py-1 text-xs">Шинжилж байна…</span>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <ImageUpIcon className="mx-auto size-10 text-muted-foreground" strokeWidth={1.25} />
              <div className="space-y-1">
                <p>Зургаа энд чирч оруулна уу</p>
                <p className="text-sm text-muted-foreground">эсвэл</p>
              </div>
              <Button variant="outline" className="rounded-full" onClick={() => fileRef.current?.click()}>
                Зураг сонгох
              </Button>
            </div>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" aria-label="Зураг сонгох" onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = "";
            }} />
        </div>

        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Эсвэл жишээ зургаас сонгоно уу:</p>
            <ul className="grid grid-cols-3 gap-3">
              {SAMPLES.map((s) => (
                <li key={s.key}>
                  <button
                    type="button"
                    onClick={() => pickSample(s)}
                    className="group block w-full space-y-1.5 text-left"
                    aria-pressed={image === s.image}
                  >
                    <span className={cn("relative block aspect-square overflow-hidden rounded-xl border-2 bg-secondary", image === s.image ? "border-primary" : "border-transparent")}>
                      <Image src={s.image} alt="" fill sizes="(min-width: 1024px) 12vw, 30vw" className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />
                    </span>
                    <span className="block text-xs">{s.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          {result && (
            <div className="space-y-2" data-testid="visual-traits">
              <p className="flex items-center gap-2 text-sm">
                <ScanSearchIcon className="size-4 text-caramel" /> Илэрсэн шинжүүд
              </p>
              <ul className="flex flex-wrap gap-2">
                {result.traits.map((t) => (
                  <li key={t} className="rounded-full bg-secondary px-3 py-1 text-xs">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {image && !scanning && (
            <Button variant="ghost" size="sm" className="rounded-full" onClick={reset}>
              <RotateCcwIcon /> Шинээр хайх
            </Button>
          )}
        </div>
      </div>

      {result && (
        <section className="space-y-6" aria-labelledby="visual-results">
          <div className="flex items-center gap-2">
            <h2 id="visual-results" className="text-3xl italic">
              Төстэй бараа
            </h2>
            <Badge variant="secondary">Демо</Badge>
          </div>
          {result.items.length ? (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 md:grid-cols-4" data-testid="visual-results">
              {result.items.map(({ product, score }) => (
                <li key={product.slug} className="space-y-2">
                  <ProductCard product={product} />
                  <p className="text-xs text-muted-foreground tabular-nums">Тохирол {score}%</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Тохирох бараа олдсонгүй.</p>
          )}
        </section>
      )}
    </div>
  );
}
