/**
 * Seed catalog (prompt §12, prices approved in D2). All copy is SAMPLE content.
 * Images are DEMO stock photos from Unsplash (public/placeholders/photos, credits in
 * CREDITS.md there) — they are not photos of the actual goods. Replace them with real
 * product photos via the admin uploader (ImageKit) before launch.
 */
import type { ProductColor, ProductSpec } from "../src/db/schema";

/** Number of demo photos per product slug: files are `/placeholders/photos/<slug>-<n>.jpg`, n = 1..count. */
const SEED_PHOTO_COUNT: Record<string, number> = {
  "arc-walnut-side-table": 1,
  "pleated-linen-table-lamp": 1,
  "dune-stoneware-vase": 2,
  "merino-crew-sweater": 2,
  "cove-boucle-lounge-chair": 2,
  "travertine-dome-lamp": 1,
  "terra-vase-trio": 2,
  "waffle-wool-throw": 2,
  "cable-knit-cardigan": 1,
  "everyday-leather-tote": 1,
  "speckled-mug-set": 1,
  "cashmere-rib-beanie": 1,
};

export function seedImages(slug: string): string[] {
  const n = SEED_PHOTO_COUNT[slug] ?? 0;
  return Array.from({ length: n }, (_, i) => `/placeholders/photos/${slug}-${i + 1}.jpg`);
}

/** Category tile image: the first photo of a representative product. */
export const SEED_CATEGORY_IMAGE: Record<string, string> = {
  living: "/placeholders/photos/cove-boucle-lounge-chair-2.jpg",
  lighting: "/placeholders/photos/pleated-linen-table-lamp-1.jpg",
  ceramics: "/placeholders/photos/dune-stoneware-vase-1.jpg",
  textiles: "/placeholders/photos/waffle-wool-throw-2.jpg",
  knitwear: "/placeholders/photos/cable-knit-cardigan-1.jpg",
  accessories: "/placeholders/photos/everyday-leather-tote-1.jpg",
};

export const SEED_CATEGORIES = [
  { slug: "living", name: "Тавилга", description: "Удаан эдэлгээтэй, байгалийн материалтай тавилга." },
  { slug: "lighting", name: "Гэрэлтүүлэг", description: "Зөөлөн, дулаан гэрэл өрөө бүрт." },
  { slug: "ceramics", name: "Керамик", description: "Гар урлалын ваар, аяга таваг." },
  { slug: "textiles", name: "Нэхмэл эдлэл", description: "Ноос, маалинган даавуун хучлага." },
  { slug: "knitwear", name: "Ноосон хувцас", description: "Мериносын болон ямааны ноосон сүлжмэл." },
  { slug: "accessories", name: "Аксессуар", description: "Өдөр тутмын жижиг эд зүйлс." },
] as const;

export type CategorySlug = (typeof SEED_CATEGORIES)[number]["slug"];

type SeedVariant = { color?: string; size?: string; priceMnt: number; compareAtMnt?: number; stock: number };

export type SeedProduct = {
  slug: string;
  name: string;
  category: CategorySlug;
  description: string;
  highlights: string[];
  tags: string[];
  specs: ProductSpec[];
  colors: ProductColor[];
  ulaanbaatarOnly?: boolean;
  variants: SeedVariant[];
};

const SIZES = ["XS", "S", "M", "L", "XL"] as const;

export const SEED_PRODUCTS: SeedProduct[] = [
  {
    slug: "arc-walnut-side-table",
    name: "Нуман хушга хажуугийн ширээ",
    category: "living",
    description: "Цул хушган модоор хийсэн, нуман хөлтэй жижиг ширээ. Буйдан, орны хажууд тохиромжтой.",
    highlights: ["Цул хушга мод", "Байгалийн тосон өнгөлгөө", "Угсрах шаардлагагүй"],
    tags: ["тавилга", "хушга", "ширээ"],
    specs: [["Хэмжээ", "45 × 45 × 52 см"], ["Материал", "Цул хушга"], ["Жин", "6.5 кг"]],
    colors: [{ name: "Хушга", hex: "#6b4a32" }],
    ulaanbaatarOnly: true,
    variants: [{ color: "Хушга", priceMnt: 690_000, stock: 8 }],
  },
  {
    slug: "pleated-linen-table-lamp",
    name: "Нугалаастай маалинган ширээний гэрэл",
    category: "lighting",
    description: "Нугалаастай маалинган бүрхүүл, керамик суурьтай ширээний гэрэл. Дулаан, зөөлөн гэрэл тусгана.",
    highlights: ["Маалинган бүрхүүл", "Керамик суурь", "E27 чийдэн"],
    tags: ["гэрэл", "маалинга"],
    specs: [["Өндөр", "48 см"], ["Чийдэн", "E27, 40W хүртэл"], ["Утас", "1.8 м"]],
    colors: [{ name: "Цөцгий", hex: "#efe6d6" }],
    variants: [{ color: "Цөцгий", priceMnt: 245_000, stock: 14 }],
  },
  {
    slug: "dune-stoneware-vase",
    name: "Манхан чулуун ваар",
    category: "ceramics",
    description: "Элсэн манханы өнгө, бүдүүлэг гадаргуутай гар хийцийн чулуун ваар.",
    highlights: ["Гар хийц", "Ус нэвтрэхгүй дотор паалан"],
    tags: ["ваар", "керамик", "бэлэг"],
    specs: [["Өндөр", "24 см"], ["Материал", "Чулуун шавар"]],
    colors: [{ name: "Элс", hex: "#d8c3a5" }],
    variants: [{ color: "Элс", priceMnt: 89_000, stock: 22 }],
  },
  {
    slug: "merino-crew-sweater",
    name: "Мериносын дугуй захтай цамц",
    category: "knitwear",
    description: "Нарийн мериносын ноосон, бүх улиралд өмсөх сонгодог цамц.",
    highlights: ["100% мериносын ноос", "Загатнахгүй", "Гараар угаана"],
    tags: ["ноос", "цамц"],
    specs: [["Материал", "100% мериносын ноос"], ["Арчилгаа", "30°C, гараар"]],
    colors: [
      { name: "Овъёос", hex: "#d9ccb4" },
      { name: "Нүүрс", hex: "#3d3a38" },
    ],
    variants: (["Овъёос", "Нүүрс"] as const).flatMap((color) =>
      SIZES.map((size) => ({ color, size, priceMnt: 229_000, stock: size === "XL" ? 0 : 6 })),
    ),
  },
  {
    slug: "cove-boucle-lounge-chair",
    name: "Буклэ амралтын сандал",
    category: "living",
    description: "Зөөлөн буклэ даавуун бүрээстэй, дугуй хэлбэрийн амралтын сандал.",
    highlights: ["Буклэ даавуу", "Царс модон хөл", "Өндөр нягтралтай хөөс"],
    tags: ["сандал", "буклэ"],
    specs: [["Хэмжээ", "78 × 80 × 74 см"], ["Суудлын өндөр", "42 см"]],
    colors: [{ name: "Сүүн цагаан", hex: "#f1ebe1" }],
    ulaanbaatarOnly: true,
    variants: [{ color: "Сүүн цагаан", priceMnt: 2_350_000, stock: 3 }],
  },
  {
    slug: "travertine-dome-lamp",
    name: "Травертин бөмбөгөр гэрэл",
    category: "lighting",
    description: "Травертин чулуун суурьтай, бөмбөгөр бүрхүүлтэй гэрэл.",
    highlights: ["Байгалийн травертин", "Бүдгэрүүлэгчтэй"],
    tags: ["гэрэл", "чулуу"],
    specs: [["Өндөр", "36 см"], ["Жин", "4.2 кг"]],
    colors: [{ name: "Травертин", hex: "#e3d6c1" }],
    variants: [{ color: "Травертин", priceMnt: 590_000, stock: 5 }],
  },
  {
    slug: "terra-vase-trio",
    name: "Терра ваарны гурвал",
    category: "ceramics",
    description: "Шаврын улаан өнгөтэй, гурван өөр хэмжээтэй ваарны багц.",
    highlights: ["3 ширхэгтэй багц", "Гар хийц"],
    tags: ["ваар", "багц"],
    specs: [["Өндөр", "12 / 18 / 24 см"]],
    colors: [{ name: "Терракота", hex: "#b5643c" }],
    variants: [{ color: "Терракота", priceMnt: 165_000, stock: 10 }],
  },
  {
    slug: "waffle-wool-throw",
    name: "Вафли хээтэй ноосон хучлага",
    category: "textiles",
    description: "Вафли нэхээстэй, зөөлөн ноосон хучлага.",
    highlights: ["Ноос, хөвөн холимог", "130 × 180 см"],
    tags: ["хучлага", "ноос"],
    specs: [["Хэмжээ", "130 × 180 см"], ["Материал", "70% ноос, 30% хөвөн"]],
    colors: [{ name: "Цөцгий", hex: "#ece3d3" }],
    variants: [{ color: "Цөцгий", priceMnt: 189_000, compareAtMnt: 229_000, stock: 12 }],
  },
  {
    slug: "cable-knit-cardigan",
    name: "Гөлмөн хээтэй кардиган",
    category: "knitwear",
    description: "Сонгодог гөлмөн хээтэй, товчтой ноосон кардиган.",
    highlights: ["Ямааны ноос холимог", "Эврэн товч"],
    tags: ["ноос", "кардиган"],
    specs: [["Материал", "80% ноос, 20% ямааны ноолуур"]],
    colors: [{ name: "Тэмээн хүрэн", hex: "#b08a5e" }],
    variants: SIZES.map((size) => ({ color: "Тэмээн хүрэн", size, priceMnt: 349_000, stock: 4 })),
  },
  {
    slug: "everyday-leather-tote",
    name: "Өдөр тутмын арьсан цүнх",
    category: "accessories",
    description: "Ургамлын аргаар идээлсэн арьсан, нуман бариултай том цүнх.",
    highlights: ["Ургамлын идээлгээтэй арьс", "Дотор халаастай"],
    tags: ["цүнх", "арьс"],
    specs: [["Хэмжээ", "38 × 32 × 12 см"]],
    colors: [{ name: "Коньяк", hex: "#8a5a36" }],
    variants: [{ color: "Коньяк", priceMnt: 289_000, stock: 7 }],
  },
  {
    slug: "speckled-mug-set",
    name: "Цэгэн хээтэй аяганы багц",
    category: "ceramics",
    description: "Цэгэн паалантай, 4 ширхэг аяганы багц.",
    highlights: ["4 ширхэг", "Аяга угаагчинд угааж болно"],
    tags: ["аяга", "бэлэг"],
    specs: [["Багтаамж", "350 мл"]],
    colors: [{ name: "Цагаан цэгэн", hex: "#f3efe8" }],
    variants: [{ color: "Цагаан цэгэн", priceMnt: 59_000, stock: 30 }],
  },
  {
    slug: "cashmere-rib-beanie",
    name: "Ноолууран малгай",
    category: "accessories",
    description: "Монгол ноолууран, судалтай сүлжмэл малгай.",
    highlights: ["100% ноолуур", "Нэг хэмжээ"],
    tags: ["ноолуур", "малгай", "бэлэг"],
    specs: [["Материал", "100% ноолуур"]],
    colors: [{ name: "Овъёос", hex: "#d9ccb4" }],
    variants: [{ color: "Овъёос", priceMnt: 119_000, stock: 18 }],
  },
];

export const REVIEW_AUTHORS = [
  "Батаа Б.",
  "Сарнай Д.",
  "Тэмүүлэн Г.",
  "Номин Э.",
  "Ану О.",
  "Билгүүн Ц.",
  "Мөнхзул А.",
  "Хулан С.",
  "Гэрэлт Н.",
  "Оюун Т.",
];

export const REVIEW_TEXT: Record<number, { title: string; body: string }[]> = {
  5: [
    { title: "Маш их таалагдсан", body: "Чанар нь зурган дээрхээс ч илүү. Дахин захиална." },
    { title: "Төгс", body: "Материал нь сайн, хүргэлт хурдан байсан." },
    { title: "Бэлэгт тохиромжтой", body: "Савалгаа нь гоё, бэлэг авсан хүн маш их баярласан." },
  ],
  4: [
    { title: "Сайн", body: "Чанар сайн, гэхдээ өнгө нь бага зэрэг өөр харагдсан." },
    { title: "Сэтгэл хангалуун", body: "Үнэдээ тохирсон. Хүргэлт нэг өдөр хоцорсон." },
  ],
  3: [{ title: "Дунд зэрэг", body: "Муу биш ч хүлээлтээс бага зэрэг доогуур байсан." }],
};

export const UB_DISTRICTS = ["Сүхбаатар", "Хан-Уул", "Баянзүрх", "Чингэлтэй", "Баянгол", "Сонгинохайрхан"];
export const RURAL_PLACES = [
  { province: "Дархан-Уул", district: "Дархан" },
  { province: "Орхон", district: "Баян-Өндөр" },
  { province: "Өвөрхангай", district: "Арвайхээр" },
];
export const CUSTOMER_NAMES = ["Энхжин", "Төгөлдөр", "Солонго", "Ганзориг", "Уянга", "Батцэцэг", "Даваа", "Цэцэгээ"];
