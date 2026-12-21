/**
 * Phase 7 in the browser: profile name edit, order timeline, a review that is offered only
 * after delivery and shows up on the product page as «Батаа Б.», the orders list, and account
 * deletion (orders kept with user_id = NULL). Delivery is advanced through admin-core
 * directly (the admin UI is covered by admin.spec.ts). Users are @example.com.
 */
import { expect, test, type Page } from "@playwright/test";
import { config } from "dotenv";
import { eq, inArray, sql } from "drizzle-orm";
import { authUsers } from "@/db/auth-schema";
import { createDb, schema } from "@/db/client";
import { advanceOrder } from "@/server/admin-core";

config({ path: ".env.local", quiet: true });
const AUTH_TIMEOUT = 30_000;
const RUN = `${Date.now()}`;
const ADMIN = "00000000-0000-0000-0000-00000000a0a0";
const emails: string[] = [];
const orders: number[] = [];

test.describe.configure({ mode: "serial" });

test.afterAll(async () => {
  const db = createDb(process.env.DATABASE_URL!);
  if (orders.length) {
    const ids = sql.join(orders.map((i) => sql`${i}`), sql`, `);
    await db.execute(sql`
      UPDATE product_variants v SET stock = v.stock + (oi.qty - oi.restocked_qty)
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE oi.variant_id = v.id AND o.id IN (${ids}) AND o.status <> 'cancelled'`);
    const pays = await db.select({ inv: schema.payments.invoiceId }).from(schema.payments).where(inArray(schema.payments.orderId, orders));
    const invs = pays.map((p) => p.inv).filter((x): x is string => !!x);
    if (invs.length) await db.delete(schema.mockQpayInvoices).where(inArray(schema.mockQpayInvoices.invoiceId, invs));
    await db.delete(schema.ebarimtReceipts).where(inArray(schema.ebarimtReceipts.orderId, orders));
    await db.delete(schema.paymentEvents).where(inArray(schema.paymentEvents.orderId, orders));
    await db.delete(schema.payments).where(inArray(schema.payments.orderId, orders));
    await db.delete(schema.orders).where(inArray(schema.orders.id, orders));
  }
  if (emails.length) {
    const us = await db.select({ id: authUsers.id }).from(authUsers).where(inArray(authUsers.email, emails));
    if (us.length) {
      const [vase] = await db.select({ id: schema.products.id }).from(schema.products).where(eq(schema.products.slug, "dune-stoneware-vase"));
      await db.delete(authUsers).where(inArray(authUsers.id, us.map((u) => u.id)));
      // Reviews cascaded away with the user: refresh the vase's cached rating.
      const { recomputeRatings } = await import("@/server/reviews-core");
      if (vase) await recomputeRatings(db, [vase.id], true);
    }
  }
  await db.$client.end();
});

async function signUp(page: Page, label: string) {
  const email = `account-e2e-${label}-${RUN}@example.com`;
  emails.push(email);
  await page.goto("/auth/sign-up?next=%2Faccount");
  await page.getByLabel("Нэр").fill("Account E2E");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(`Pw-${crypto.randomUUID()}`);
  await page.getByRole("button", { name: "Бүртгэл үүсгэх" }).click();
  await expect(page).toHaveURL(/\/account$/, { timeout: AUTH_TIMEOUT });
  return email;
}

/** Vase through the mock QPay flow; returns the order id. */
async function buyVase(page: Page): Promise<number> {
  await page.goto("/products/dune-stoneware-vase");
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);
  await page.getByRole("button", { name: /Сагсанд нэмэх/ }).click();
  await (await saved).finished();
  await page.goto("/checkout");
  await page.getByLabel("Хүлээн авагчийн нэр").fill("Батаа Болд");
  await page.getByLabel("Утас").fill("99112233");
  await page.getByLabel("Дүүрэг").selectOption("Хан-Уул");
  await page.getByLabel("Хороо").fill("11-р хороо");
  await page.getByLabel("Дэлгэрэнгүй хаяг").fill("Тест хотхон 5-р байр, 12 тоот");
  await page.getByRole("button", { name: /QPay-ээр төлөх/ }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/\d+$/, { timeout: 20_000 });
  const id = Number(/pay\/(\d+)/.exec(page.url())![1]);
  orders.push(id);
  await page.getByRole("button", { name: "Демо: төлбөр төлөгдсөн болгох" }).click();
  await expect(page).toHaveURL(/\/checkout\/success/, { timeout: 20_000 });
  return id;
}

test("account: name, timeline, review after delivery, orders list, delete", async ({ page }, info) => {
  const email = await signUp(page, info.project.name);

  // Empty account: no orders, no address yet, AI block reserved.
  await expect(page.getByRole("heading", { name: /Сайн байна уу, Account/ })).toBeVisible();
  await expect(page.getByText("Одоогоор захиалга алга.")).toBeVisible();
  await expect(page.getByTestId("ai-history-empty")).toBeVisible();

  // Profile name. (#profile-name: Next keeps the sign-up page mounted but hidden, and its
  // field is labelled «Нэр» too.)
  await page.getByRole("button", { name: "Засах" }).click();
  await page.locator("#profile-name").fill("  ");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  // (role=alert alone also matches Next's route announcer)
  await expect(page.getByRole("alert").filter({ hasText: "Нэрээ оруулна уу." })).toBeVisible();
  await page.locator("#profile-name").fill("Батаа Болд");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByTestId("profile-name")).toHaveText("Батаа Болд");
  await page.reload();
  await expect(page.getByTestId("profile-name")).toHaveText("Батаа Болд");

  // Paid order: timeline at «Төлөгдсөн», no review button yet.
  const id = await buyVase(page);
  await page.goto(`/account/orders/${id}`);
  await expect(page.locator('[data-step="paid"]')).toHaveAttribute("data-done", "true");
  await expect(page.locator('[data-step="processing"]')).toHaveAttribute("data-done", "false");
  await expect(page.getByRole("button", { name: "Сэтгэгдэл бичих" })).toHaveCount(0);
  await expect(page.getByText("Бараа хүргэгдсэний дараа сэтгэгдэл бичих")).toBeVisible();
  await expect(page.getByTestId("order-help")).toContainText(`ORD-${id}`);

  // Delivered (admin-core) → full timeline, review offered.
  const db = createDb(process.env.DATABASE_URL!);
  for (const to of ["processing", "shipped", "delivered"] as const) {
    expect(await advanceOrder(db, { orderId: id, to, carrier: "Өөрийн жолооч", trackingNumber: "TRK-7", adminId: ADMIN })).toEqual({ ok: true });
  }
  await db.$client.end();
  await page.reload();
  await expect(page.locator('[data-step="delivered"]')).toHaveAttribute("data-done", "true");
  await expect(page.getByTestId("order-timeline")).toContainText("Өөрийн жолооч · TRK-7");

  await page.getByRole("button", { name: "Сэтгэгдэл бичих" }).click();
  await page.getByRole("button", { name: "Нийтлэх" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Од сонгоно уу." })).toBeVisible();
  await page.getByLabel("4 од").check({ force: true });
  const body = `Савалгаа сайн, өнгө нь гоё ${RUN}`;
  await page.getByLabel("Сэтгэгдэл", { exact: true }).fill(body);
  await page.getByRole("button", { name: "Нийтлэх" }).click();
  await expect(page.getByRole("button", { name: "Сэтгэгдэл засах" })).toBeVisible();

  // On the product page, as «Батаа Б.» (never the email).
  await page.goto("/products/dune-stoneware-vase#reviews");
  const mine = page.locator("#reviews li").filter({ hasText: body });
  await expect(mine).toBeVisible();
  await expect(mine).toContainText("Батаа Б.");
  await expect(page.locator("#reviews")).not.toContainText(email);

  // Orders list + last address on the account page.
  await page.goto("/account/orders");
  await expect(page.getByTestId("order-list").getByRole("link", { name: `ORD-${id}` })).toBeVisible();
  await page.goto("/account");
  await expect(page.getByTestId("last-address")).toContainText("Тест хотхон 5-р байр");

  // Delete: wrong email refused, then deleted → signed out, order kept without owner.
  await page.getByRole("button", { name: "Бүртгэл устгах" }).click();
  await page.getByLabel(/гэж бичнэ үү/).fill("wrong@example.com");
  await page.getByRole("button", { name: "Бүрмөсөн устгах" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Баталгаажуулахын тулд имэйл хаягаа яг оруулна уу." })).toBeVisible();
  await page.getByLabel(/гэж бичнэ үү/).fill(email);
  await page.getByRole("button", { name: "Бүрмөсөн устгах" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
  await page.goto("/account");
  await expect(page).toHaveURL(/\/auth\/sign-in/);

  const db2 = createDb(process.env.DATABASE_URL!);
  expect(await db2.select().from(authUsers).where(eq(authUsers.email, email))).toHaveLength(0);
  const [o] = await db2.select({ userId: schema.orders.userId }).from(schema.orders).where(eq(schema.orders.id, id));
  expect(o.userId).toBeNull();
  await db2.$client.end();
  await page.goto("/products/dune-stoneware-vase#reviews");
  await expect(page.locator("#reviews li").filter({ hasText: body })).toHaveCount(0);
});

test("expired session cache: public pages refresh it in the proxy, the bag still loads", async ({ page, context }, info) => {
  await signUp(page, `${info.project.name}-cache`);
  // Simulate the 5-minute session_data cookie running out (the session_token stays).
  const all = await context.cookies();
  expect(all.some((c) => c.name.endsWith("session_token"))).toBe(true);
  await context.clearCookies({ name: /session_data$/ });

  const res = await page.goto("/cart");
  // The proxy minted a fresh cache cookie; the render never had to (that used to throw).
  expect((await res!.allHeaders())["set-cookie"] ?? "").toContain("session_data");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Сагсыг ачаалж чадсангүй")).toHaveCount(0);
  expect((await context.cookies()).some((c) => c.name.endsWith("session_data"))).toBe(true);
});
