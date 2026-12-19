"use server";

import { updateTag } from "next/cache";
import { db } from "@/db";
import { requireAdmin } from "@/lib/auth/session";
import { isImageKitUrl } from "@/lib/imagekit";
import { fieldErrors, productSchema, type ProductInput } from "@/lib/product-form";
import { PRODUCTS_TAG } from "./catalog";
import { saveProduct, setProductStatus, type SaveError } from "./products-core";

export type SaveState = { ok: true; id: number } | { ok: false; error: string; fields?: Record<string, string> };

const MESSAGES: Record<SaveError, string> = {
  not_found: "Бараа олдсонгүй.",
  slug_taken: "Энэ slug өөр бараанд ашиглагдсан байна.",
  sku_taken: "Энэ SKU өөр бараанд ашиглагдсан байна",
  option_duplicate: "Ижил өнгө + хэмжээтэй хувилбар давхардсан.",
  category_missing: "Ангилал олдсонгүй.",
  variant_mismatch: "Хувилбарын мэдээлэл хуучирсан байна. Хуудсыг шинэчилнэ үү.",
};

/** Media must come from our ImageKit account (the uploader) or the bundled placeholders. */
const allowedMedia = (url: string) => isImageKitUrl(url) || /^\/placeholders\/[\w./-]+$/.test(url);

export async function saveProductAction(input: ProductInput): Promise<SaveState> {
  const admin = await requireAdmin("/admin/products");
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Талбаруудаа шалгана уу.", fields: fieldErrors(parsed.error.issues) };
  const bad = parsed.data.media.findIndex((m) => !allowedMedia(m.url));
  if (bad !== -1) return { ok: false, error: "Зөвхөн ImageKit-ээр байршуулсан файл ашиглана.", fields: { [`media.${bad}.url`]: "Зөвшөөрөгдөөгүй хаяг" } };

  const r = await saveProduct(db(), parsed.data);
  if (!r.ok) {
    const field = r.error === "slug_taken" ? "slug" : r.error === "sku_taken" ? "variants" : undefined;
    return { ok: false, error: r.detail ? `${MESSAGES[r.error]}: ${r.detail}` : MESSAGES[r.error], fields: field ? { [field]: MESSAGES[r.error] } : undefined };
  }
  console.info(`[admin] product ${r.id} saved by admin:${admin.id}`);
  updateTag(PRODUCTS_TAG);
  return { ok: true, id: r.id };
}

export async function setProductStatusAction(id: number, status: "draft" | "active" | "archived"): Promise<SaveState> {
  await requireAdmin("/admin/products");
  if (!Number.isSafeInteger(id) || !["draft", "active", "archived"].includes(status)) return { ok: false, error: "Буруу хүсэлт." };
  if (!(await setProductStatus(db(), id, status))) return { ok: false, error: MESSAGES.not_found };
  updateTag(PRODUCTS_TAG);
  return { ok: true, id };
}
