/**
 * Phase 5 in the browser (VERIFY_MN_MODE=mock): bag → checkout form → QPay pay page →
 * simulated bank payment (signed callback through the real handler) → success page;
 * and cancelling a pending order puts the stock back. One @example.com user per worker.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { inArray, sql } from "drizzle-orm";
import { authUsers } from "@/db/auth-schema";
import { createDb, schema } from "@/db/client";

config({ path: ".env.local", quiet: true });
const AUTH_TIMEOUT = 30_000;
const created: string[] = [];

test.afterAll(async () => {
  if (!created.length) return;
  const db = createDb(process.env.DATABASE_URL!);
  const us = await db.select({ id: authUsers.id }).from(authUsers).where(inArray(authUsers.email, created));
  const uids = us.map((u) => u.id);
  if (uids.length) {
    const os = await db.select({ id: schema.orders.id }).from(schema.orders).where(inArray(schema.orders.userId, uids));
    const oids = os.map((o) => o.id);
    if (oids.length) {
      // Put reserved stock back for anything still pending, then remove the test orders.
      await db.execute(sql`
        UPDATE product_variants v SET stock = v.stock + (oi.qty - oi.restocked_qty)
        FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE oi.variant_id = v.id AND o.id IN (${sql.join(oids.map((i) => sql`${i}`), sql`, `)}) AND o.status <> 'cancelled'`);
      const pays = await db.select({ inv: schema.payments.invoiceId }).from(schema.payments).where(inArray(schema.payments.orderId, oids));
      const invs = pays.map((p) => p.inv).filter((x): x is string => !!x);
      if (invs.length) await db.delete(schema.mockQpayInvoices).where(inArray(schema.mockQpayInvoices.invoiceId, invs));
      await db.delete(schema.ebarimtReceipts).where(inArray(schema.ebarimtReceipts.orderId, oids));
      await db.delete(schema.refunds).where(inArray(schema.refunds.orderId, oids));
      await db.delete(schema.paymentEvents).where(inArray(schema.paymentEvents.orderId, oids));
      await db.delete(schema.payments).where(inArray(schema.payments.orderId, oids));
      await db.delete(schema.orders).where(inArray(schema.orders.id, oids));
    }
    await db.delete(authUsers).where(inArray(authUsers.id, uids));
  }
  await db.$client.end();
});

async function clickAndSave(page: Page, target: Locator) {
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);
  await target.click();
  const res = await saved;
  await res.finished();
}

async function signUp(page: Page, label: string) {
  const email = `checkout-e2e-${label}-${Date.now()}@example.com`;
  created.push(email);
  await page.goto("/auth/sign-up?next=%2Fcart");
  await page.getByLabel("Нэр").fill("Checkout E2E");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(`Pw-${crypto.randomUUID()}`);
  await page.getByRole("button", { name: "Бүртгэл үүсгэх" }).click();
  await expect(page).toHaveURL(/\/cart$/, { timeout: AUTH_TIMEOUT });
}

async function addVase(page: Page) {
  await page.goto("/products/dune-stoneware-vase");
  await clickAndSave(page, page.getByRole("button", { name: /Сагсанд нэмэх/ }));
  await page.keyboard.press("Escape");
}

async function fillCheckout(page: Page) {
  await page.goto("/checkout");
  await page.getByLabel("Хүлээн авагчийн нэр").fill("Бат Болд");
  await page.getByLabel("Утас").fill("99112233");
  await page.getByLabel("Дүүрэг").selectOption("Хан-Уул");
  await page.getByLabel("Хороо").fill("11-р хороо");
  await page.getByLabel("Дэлгэрэнгүй хаяг").fill("Тест хотхон 5-р байр, 12 тоот");
}

/** Order state straight from the DB: status and how much of it is back in stock. */
const orderState = async (page: Page) => {
  const id = Number(/(\d+)(?:$|\?)|order=(\d+)/.exec(page.url())?.slice(1).find(Boolean));
  const db = createDb(process.env.DATABASE_URL!);
  const [r] = await db
    .execute<{ status: string; qty: number; restocked: number }>(
      sql`SELECT o.status, sum(oi.qty)::int qty, sum(oi.restocked_qty)::int restocked FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.id = ${id} GROUP BY o.status`,
    )
    .then((x) => x.rows);
  await db.$client.end();
  return r;
};

test.describe.configure({ mode: "serial" });

test("checkout → QPay (mock) → paid", async ({ page }, info) => {
  await signUp(page, `${info.project.name}-pay`);
  await addVase(page);
  await fillCheckout(page);
  await expect(page.getByTestId("checkout-total")).toHaveText("94,000₮"); // 89,000 + 5,000 standard
  // Validation runs on the server too.
  await page.getByLabel("Утас").fill("123");
  await page.getByRole("button", { name: /QPay-ээр төлөх/ }).click();
  await expect(page.getByText("Утасны дугаар 8 оронтой")).toBeVisible();
  // What was typed survives the failed attempt (React resets uncontrolled fields otherwise).
  await expect(page.getByLabel("Хүлээн авагчийн нэр")).toHaveValue("Бат Болд");
  await expect(page.getByLabel("Дэлгэрэнгүй хаяг")).toHaveValue("Тест хотхон 5-р байр, 12 тоот");
  await expect(page.getByLabel("Дүүрэг")).toHaveValue("Хан-Уул");
  await page.getByLabel("Утас").fill("99112233");

  await page.getByRole("button", { name: /QPay-ээр төлөх/ }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/\d+$/, { timeout: 20_000 });
  await expect(page.getByTestId("pay-amount")).toHaveText("94,000₮");
  await expect(page.getByTestId("mock-qr")).toBeVisible();
  await expect(page.getByText("БАТУ МАЙНД").first()).toBeVisible();
  expect(await orderState(page)).toEqual({ status: "pending", qty: 1, restocked: 0 }); // reserved

  await page.getByRole("button", { name: "Демо: төлбөр төлөгдсөн болгох" }).click();
  await expect(page).toHaveURL(/\/checkout\/success\?order=\d+$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Баярлалаа!" })).toBeVisible();
  expect(await orderState(page)).toEqual({ status: "paid", qty: 1, restocked: 0 }); // stays sold

  // eBarimt is issued inside this request: lottery + QR shown once, never again.
  await expect(page.getByTestId("ebarimt-lottery")).toHaveText(/^ДЕМО \d{8}$/, { timeout: 20_000 });
  await expect(page.getByTestId("ebarimt-qr")).toBeVisible();
  const ddtd = await page.getByTestId("ebarimt-ddtd").textContent();
  expect(ddtd).toMatch(/^\d{33}$/);
  await page.reload();
  await expect(page.getByTestId("ebarimt-ddtd")).toHaveText(ddtd!);
  await expect(page.getByTestId("ebarimt-lottery")).toHaveCount(0);
  await expect(page.getByText("дахин харуулах боломжгүй")).toBeVisible();

  // The paid line left the bag; the account lists the order as paid.
  await page.goto("/cart");
  await expect(page.getByText("Сагс хоосон байна")).toBeVisible();
  await page.goto("/account");
  await expect(page.getByText("Төлөгдсөн").first()).toBeVisible();
});

test("cancelling a pending order restores the stock", async ({ page }, info) => {
  await signUp(page, `${info.project.name}-cancel`);
  await addVase(page);
  await fillCheckout(page);
  await page.getByRole("button", { name: /QPay-ээр төлөх/ }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/\d+$/, { timeout: 20_000 });
  expect(await orderState(page)).toEqual({ status: "pending", qty: 1, restocked: 0 });

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Цуцлах" }).click();
  await expect(page).toHaveURL(/\/checkout\/cancel\?order=\d+$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Захиалга цуцлагдлаа" })).toBeVisible();
  expect(await orderState(page)).toEqual({ status: "cancelled", qty: 1, restocked: 1 }); // back in stock
});

test("payment endpoints refuse strangers", async ({ request }) => {
  expect((await request.get("/api/payments/1001/status")).status()).toBe(401);
  expect((await request.get("/api/verify/qpay/callback?invoiceId=x")).status()).toBe(401);
  expect((await request.get("/api/verify/qpay/callback?invoiceId=x", { headers: { "x-verify-signature": `t=${Math.floor(Date.now() / 1000)},s=${"0".repeat(64)}` } })).status()).toBe(401);
  expect((await request.get("/api/cron/reconcile")).status()).toBe(401);
  expect((await request.get("/api/cron/reconcile", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  const ok = await request.get("/api/cron/reconcile", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(ok.status()).toBe(200);
  expect(Object.keys(await ok.json())).toEqual(expect.arrayContaining(["checked", "paid", "holdsExpired"]));
});

test("the checkout redirects anonymous visitors to sign in", async ({ page }) => {
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/auth\/sign-in\?next=%2Fcheckout/);
});

