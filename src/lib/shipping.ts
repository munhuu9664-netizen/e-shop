// Shipping rules (D3, D4), shared by the checkout form and the server (the server decides).
import { FREE_SHIPPING_THRESHOLD_MNT, SHIPPING_RATES_MNT, type ShippingMethod } from "./constants";

export const ULAANBAATAR = "Улаанбаатар";

export const UB_DISTRICTS = [
  "Багануур",
  "Багахангай",
  "Баянгол",
  "Баянзүрх",
  "Налайх",
  "Сонгинохайрхан",
  "Сүхбаатар",
  "Хан-Уул",
  "Чингэлтэй",
] as const;

/** 21 aimags; delivery goes to the aimag centre (D4). */
export const AIMAGS = [
  "Архангай",
  "Баян-Өлгий",
  "Баянхонгор",
  "Булган",
  "Говь-Алтай",
  "Говьсүмбэр",
  "Дархан-Уул",
  "Дорноговь",
  "Дорнод",
  "Дундговь",
  "Завхан",
  "Орхон",
  "Өвөрхангай",
  "Өмнөговь",
  "Сүхбаатар",
  "Сэлэнгэ",
  "Төв",
  "Увс",
  "Ховд",
  "Хөвсгөл",
  "Хэнтий",
] as const;

export const PROVINCES = [ULAANBAATAR, ...AIMAGS] as const;
export const isProvince = (p: string): boolean => (PROVINCES as readonly string[]).includes(p);

export const SHIPPING_LABELS: Record<ShippingMethod, { title: string; eta: string }> = {
  standard: { title: "Энгийн хүргэлт", eta: "Улаанбаатар, 1–3 хоног" },
  express: { title: "Шуурхай хүргэлт", eta: "Улаанбаатар, тэр өдөртөө" },
  rural: { title: "Аймгийн төв", eta: "3–7 хоног" },
};

/** Methods allowed for a province. Large furniture never leaves Ulaanbaatar. */
export function allowedMethods(province: string, hasUbOnlyItem: boolean): ShippingMethod[] {
  if (province === ULAANBAATAR) return ["standard", "express"];
  if (!isProvince(province) || hasUbOnlyItem) return [];
  return ["rural"];
}

/** Free standard delivery in Ulaanbaatar from 300,000₮ (D3). */
export function shippingCost(method: ShippingMethod, subtotalMnt: number): number {
  if (method === "standard" && subtotalMnt >= FREE_SHIPPING_THRESHOLD_MNT) return 0;
  return SHIPPING_RATES_MNT[method];
}

/** VAT included in the price (B3): tax = total / 11, rounded to whole ₮. */
export const includedVat = (totalMnt: number, vatEnabled: boolean) => (vatEnabled ? Math.round(totalMnt / 11) : 0);
