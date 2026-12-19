import { z } from "zod";

// Shared by the admin editor (client) and the save action (server): one source of rules.

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SKU_RE = /^[A-Z0-9][A-Z0-9-]{1,39}$/;

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === "" ? null : s))
    .nullable()
    .optional();

export const variantSchema = z
  .object({
    id: z.number().int().positive().optional(),
    sku: z.string().trim().toUpperCase().regex(SKU_RE, "SKU: латин том үсэг, тоо, зураас (2–40)."),
    color: optText(40),
    size: optText(20),
    priceMnt: z.number().int("Үнэ бүхэл ₮ байна.").min(100, "Үнэ 100₮-өөс их.").max(100_000_000),
    compareAtMnt: z.number().int().positive().nullable().optional(),
    stock: z.number().int().min(0, "Нөөц 0-ээс бага байж болохгүй.").max(1_000_000),
    lowStockThreshold: z.number().int().min(0).max(100_000),
  })
  .refine((v) => v.compareAtMnt == null || v.compareAtMnt > v.priceMnt, { message: "Хуучин үнэ одоогийн үнээс их байна.", path: ["compareAtMnt"] });

export const mediaSchema = z.object({
  type: z.enum(["image", "video"]),
  url: z.string().trim().min(1).max(1000),
  alt: z.string().trim().max(200).default(""),
});

export const productSchema = z
  .object({
    id: z.number().int().positive().optional(),
    name: z.string().trim().min(1, "Нэрээ оруулна уу.").max(120),
    slug: z.string().trim().toLowerCase().regex(SLUG_RE, "Slug: латин жижиг үсэг, тоо, зураас.").max(80),
    description: z.string().trim().max(5000).default(""),
    highlights: z.array(z.string().trim().min(1).max(120)).max(8).default([]),
    categoryId: z.number({ message: "Ангиллаа сонгоно уу." }).int().positive("Ангиллаа сонгоно уу."),
    brand: z.string().trim().max(60).default(""),
    tags: z.array(z.string().trim().min(1).max(30)).max(12).default([]),
    specs: z.array(z.tuple([z.string().trim().min(1).max(60), z.string().trim().min(1).max(200)])).max(20).default([]),
    colors: z
      .array(z.object({ name: z.string().trim().min(1).max(40), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Өнгө #RRGGBB."), image: z.string().max(1000).optional() }))
      .max(12)
      .default([]),
    status: z.enum(["draft", "active", "archived"]),
    deliveryZone: z.enum(["all", "ulaanbaatar_only"]),
    seoTitle: optText(70),
    seoDescription: optText(160),
    variants: z.array(variantSchema).min(1, "Дор хаяж нэг хувилбар (SKU) нэмнэ үү.").max(50),
    media: z.array(mediaSchema).max(12),
  })
  .superRefine((p, ctx) => {
    const skus = new Set<string>();
    const opts = new Set<string>();
    p.variants.forEach((v, i) => {
      if (skus.has(v.sku)) ctx.addIssue({ code: "custom", path: ["variants", i, "sku"], message: "SKU давхардсан." });
      skus.add(v.sku);
      const key = `${v.color ?? ""}|${v.size ?? ""}`;
      if (opts.has(key)) ctx.addIssue({ code: "custom", path: ["variants", i, "size"], message: "Ижил өнгө + хэмжээтэй хувилбар давхардсан." });
      opts.add(key);
    });
    if (p.status === "active" && !p.media.some((m) => m.type === "image")) {
      ctx.addIssue({ code: "custom", path: ["media"], message: "Идэвхтэй бараанд дор хаяж нэг зураг хэрэгтэй." });
    }
  });

export type ProductInput = z.input<typeof productSchema>;
export type ProductData = z.output<typeof productSchema>;

/** "Манхан чулуун ваар" → latin-ish slug (Mongolian Cyrillic transliteration). */
const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", ө: "u",
  п: "p", р: "r", с: "s", т: "t", у: "u", ү: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .split("")
    .map((c) => TRANSLIT[c] ?? c)
    .join("")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Flattens zod issues to "path.to.field" → message for the editor. */
export function fieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) out[i.path.map(String).join(".")] ??= i.message;
  return out;
}
