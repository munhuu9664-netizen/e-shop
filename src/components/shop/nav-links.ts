import { GIFT_THRESHOLD_MNT } from "@/lib/constants";

export const NAV_LINKS = [
  { href: "/products", label: "Бүх бараа" },
  { href: "/products?sort=newest", label: "Шинэ ирсэн" },
  { href: `/products?maxPrice=${GIFT_THRESHOLD_MNT}`, label: `${(GIFT_THRESHOLD_MNT / 1000).toLocaleString("en-US")}к₮ хүртэлх бэлэг` },
  { href: "/compare", label: "Харьцуулах" },
] as const;
