"use server";

import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { auth } from "@/lib/auth/server";
import { isAdmin, requireUser } from "@/lib/auth/session";
import { SHOW_SAMPLE_CONTENT } from "@/lib/flags";
import { getProfile } from "./account";
import { PRODUCTS_TAG, REVIEWS_TAG } from "./catalog";
import { deleteUserAccount, REVIEW_BODY_MAX, REVIEW_TITLE_MAX, upsertReview } from "./reviews-core";

export type FormState = { ok?: boolean; error?: string; fields?: Record<string, string> } | null;
const FAILED = "Алдаа гарлаа. Дахин оролдоно уу.";

const nameSchema = z.string().trim().min(1, "Нэрээ оруулна уу.").max(80, "Нэр 80 тэмдэгтээс ихгүй байна.");

export async function updateNameAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireUser("/account");
  const parsed = nameSchema.safeParse(form.get("name"));
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields: { name: "1" } };
  try {
    const { error } = await auth.updateUser({ name: parsed.data });
    if (error) {
      console.error("[account] updateUser failed:", error.status, error.code);
      return { error: FAILED };
    }
  } catch (e) {
    console.error("[account] updateUser threw:", e instanceof Error ? e.message : "unknown");
    return { error: FAILED };
  }
  refresh();
  return { ok: true };
}

const reviewSchema = z.object({
  productId: z.coerce.number().int().positive().max(2_147_483_647),
  rating: z.coerce.number().int().min(1, "Од сонгоно уу.").max(5),
  title: z.string().max(REVIEW_TITLE_MAX, `Гарчиг ${REVIEW_TITLE_MAX} тэмдэгтээс ихгүй.`),
  body: z.string().max(REVIEW_BODY_MAX, `Сэтгэгдэл ${REVIEW_BODY_MAX} тэмдэгтээс ихгүй.`),
});

export async function submitReviewAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account/orders");
  const parsed = reviewSchema.safeParse({
    productId: form.get("productId"),
    rating: form.get("rating") ?? 0,
    title: form.get("title") ?? "",
    body: form.get("body") ?? "",
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue.path[0] === "productId" ? FAILED : issue.message, fields: { [String(issue.path[0])]: "1" } };
  }
  const profile = await getProfile(user.id);
  const r = await upsertReview(db(), { userId: user.id, userName: profile?.name || user.name, ...parsed.data }, { includeSamples: SHOW_SAMPLE_CONTENT });
  if (!r.ok) {
    return {
      error:
        r.error === "not_delivered"
          ? "Зөвхөн хүргэгдсэн захиалгын бараанд сэтгэгдэл бичих боломжтой."
          : r.error === "invalid_rating"
            ? "Од сонгоно уу."
            : "Сэтгэгдэл хэт урт байна.",
    };
  }
  updateTag(`${REVIEWS_TAG}:${parsed.data.productId}`);
  updateTag(PRODUCTS_TAG); // rating on cards and the product page
  refresh();
  return { ok: true };
}

export async function deleteAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account");
  const typed = String(form.get("confirm") ?? "").trim().toLowerCase();
  if (!typed || typed !== user.email.toLowerCase()) return { error: "Баталгаажуулахын тулд имэйл хаягаа яг оруулна уу.", fields: { confirm: "1" } };
  // An admin deleting themselves could lock the shop out of its own admin area.
  if (await isAdmin(user.id)) return { error: "Админ эрхтэй бүртгэлийг энд устгах боломжгүй. Эхлээд эрхийг шилжүүлнэ үү." };

  // Plan §7: sign out first (revokes the session, clears cookies), then delete the row.
  const out = await auth.signOut().catch((e: unknown) => ({ error: e }));
  if (out && "error" in out && out.error) {
    console.error("[account] signOut before delete failed");
    return { error: FAILED };
  }
  let reviewed: number[];
  try {
    reviewed = await deleteUserAccount(db(), user.id, { includeSamples: SHOW_SAMPLE_CONTENT });
  } catch (e) {
    console.error("[account] delete failed for", user.id, e instanceof Error ? e.message : "unknown");
    return { error: "Бүртгэл устгаж чадсангүй. Та гарсан байна — дахин нэвтэрч оролдох эсвэл бидэнтэй холбогдоно уу." };
  }
  console.info("[account] deleted", user.id);
  for (const id of reviewed) updateTag(`${REVIEWS_TAG}:${id}`);
  if (reviewed.length) updateTag(PRODUCTS_TAG);
  redirect("/");
}

export async function signOutAction() {
  await auth.signOut();
  redirect("/");
}
