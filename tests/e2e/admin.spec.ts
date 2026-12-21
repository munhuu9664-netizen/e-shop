/**
 * Phase 6 in the browser: an admin moves a paid order through the state machine, records a
 * refund (duplicate bank reference refused), downloads the finance CSV, edits stock inline
 * and creates a product. Non-admins get 404 everywhere under /admin and on admin APIs.
 * Users are @example.com; the admin role is set directly on the test user's row.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { config } from "dotenv";
import { eq, inArray, like, sql } from "drizzle-orm";
import { authUsers } from "@/db/auth-schema";
import { createDb, schema } from "@/db/client";

config({ path: ".env.local", quiet: true });
const AUTH_TIMEOUT = 30_000;
const created: string[] = [];
const RUN = `${Date.now()}`;

test.describe.configure({ mode: "serial" });

test.afterAll(async () => {
  const db = createDb(process.env.DATABASE_URL!);
  await db.delete(schema.products).where(like(schema.products.slug, `zz-e2e-${RUN}%`));
  if (created.length) {
    const us = await db.select({ id: authUsers.id }).from(authUsers).where(inArray(authUsers.email, created));
    const uids = us.map((u) => u.id);
    if (uids.length) {
      const os = await db.select({ id: schema.orders.id }).from(schema.orders).where(inArray(schema.orders.userId, uids));
      const oids = os.map((o) => o.id);
      if (oids.length) {
        // Put back what is still out of stock because of these test orders.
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
      await db.delete(schema.refunds).where(inArray(schema.refunds.createdBy, uids));
      await db.delete(authUsers).where(inArray(authUsers.id, uids));
    }
  }
  await db.$client.end();
});

async function signUp(page: Page, label: string, next = "/cart") {
  const email = `admin-e2e-${label}-${RUN}@example.com`;
  created.push(email);
  await page.goto(`/auth/sign-up?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Нэр").fill(`Admin E2E ${label}`);
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(`Pw-${crypto.randomUUID()}`);
  await page.getByRole("button", { name: "Бүртгэл үүсгэх" }).click();
  await expect(page).toHaveURL(new RegExp(`${next.replace(/\//g, "\\/")}$`), { timeout: AUTH_TIMEOUT });
  return email;
}

async function makeAdmin(email: string) {
  const db = createDb(process.env.DATABASE_URL!);
  await db.update(authUsers).set({ role: "admin" }).where(eq(authUsers.email, email));
  await db.$client.end();
}

/** A customer buys the vase through the mock QPay flow; returns the order id. */
async function paidOrder(browser: Browser, label: string): Promise<number> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signUp(page, label);
  await page.goto("/products/dune-stoneware-vase");
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);
  await page.getByRole("button", { name: /Сагсанд нэмэх/ }).click();
  await (await saved).finished();
  await page.goto("/checkout");
  await page.getByLabel("Хүлээн авагчийн нэр").fill("Бат Болд");
  await page.getByLabel("Утас").fill("99112233");
  await page.getByLabel("Дүүрэг").selectOption("Хан-Уул");
  await page.getByLabel("Хороо").fill("11-р хороо");
  await page.getByLabel("Дэлгэрэнгүй хаяг").fill("Тест хотхон 5-р байр, 12 тоот");
  await page.getByRole("button", { name: /QPay-ээр төлөх/ }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/\d+$/, { timeout: 20_000 });
  const id = Number(/pay\/(\d+)/.exec(page.url())![1]);
  await page.getByRole("button", { name: "Демо: төлбөр төлөгдсөн болгох" }).click();
  await expect(page).toHaveURL(/\/checkout\/success/, { timeout: 20_000 });
  await expect(page.getByTestId("ebarimt-ddtd")).toBeVisible({ timeout: 20_000 });
  await ctx.close();
  return id;
}

test("non-admins get 404 on admin pages and admin APIs", async ({ page }, info) => {
  await signUp(page, `${info.project.name}-user`);
  for (const path of ["/admin", "/admin/orders", "/admin/products/new", "/admin/finance"]) {
    await page.goto(path);
    await expect(page.getByText("Энэ өрөө хоосон байна")).toBeVisible();
  }
  expect((await page.request.get("/admin/finance/export")).status()).toBe(404);
  expect((await page.request.get("/api/imagekit/auth")).status()).toBe(404);
});

test("admin: fulfil, refund, finance CSV", async ({ page, browser }, info) => {
  const orderId = await paidOrder(browser, `${info.project.name}-buyer`);
  const email = await signUp(page, `${info.project.name}-admin`, "/account");
  await makeAdmin(email);

  // Through the account menu (it used to throw on open: label outside a Menu.Group).
  await page.goto("/");
  await page.getByRole("button", { name: "Миний бүртгэл" }).click();
  await expect(page.getByRole("menu")).toContainText("Admin E2E");
  await page.getByRole("menuitem", { name: "Хяналтын самбар" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Хяналтын самбар" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByTestId("kpi-revenue")).toHaveText(/₮$/);

  await page.goto(`/admin/orders?q=ORD-${orderId}`);
  await expect(page.getByTestId("admin-order-row")).toHaveCount(1);
  await page.getByRole("link", { name: `ORD-${orderId}` }).click();
  await expect(page.getByTestId("admin-order-total")).toHaveText("94,000₮");
  await expect(page.getByTestId("admin-receipts")).toContainText("Олгогдсон");

  // State machine: only the next step is offered.
  await expect(page.getByRole("button", { name: "Хүргэгдсэн гэж тэмдэглэх" })).toHaveCount(0);
  await page.getByRole("button", { name: "Бэлтгэж эхлэх" }).click();
  await expect(page.getByTestId("ship-form")).toBeVisible();
  await page.getByLabel("Тээвэрлэгч / жолооч").fill("Өөрийн жолооч");
  await page.getByLabel("Tracking / утас").fill("TRK-42");
  await page.getByRole("button", { name: "Хүргэлтэд гаргах" }).click();
  await page.getByRole("button", { name: "Хүргэгдсэн гэж тэмдэглэх" }).click();
  await expect(page.locator("main [data-status]").first()).toHaveAttribute("data-status", "delivered");

  // Refund 10,000₮ by bank, then the same reference again → refused.
  const ref = `E2E-${RUN}-${info.project.name}`;
  await page.getByTestId("refund-open").click();
  await page.getByLabel("Дүн (₮)").fill("10000");
  await page.getByLabel("Банкны гүйлгээний дугаар").fill(ref);
  await page.getByLabel("Шалтгаан").fill("Жижиг цууралт");
  await page.getByRole("button", { name: "Бүртгэх" }).click();
  await expect(page.getByTestId("admin-refunds")).toContainText(ref);
  await expect(page.locator("main [data-status]").first()).toHaveAttribute("data-status", "partially_refunded");
  // The receipt was returned and reissued for 84,000₮.
  await expect(page.getByTestId("admin-receipts")).toContainText("Буцаагдсан");
  await expect(page.getByTestId("admin-receipts")).toContainText("84,000₮");

  await page.getByTestId("refund-open").click();
  await page.getByLabel("Дүн (₮)").fill("1000");
  await page.getByLabel("Банкны гүйлгээний дугаар").fill(ref);
  await page.getByLabel("Шалтгаан").fill("Давхар");
  await page.getByRole("button", { name: "Бүртгэх" }).click();
  await expect(page.getByRole("alert")).toHaveText("Энэ гүйлгээний дугаар өмнө нь бүртгэгдсэн байна.");
  await expect(page.getByLabel("Шалтгаан")).toHaveValue("Давхар"); // the form kept its values
  await page.keyboard.press("Escape");

  await expect(page.getByTestId("order-activity")).toContainText("Буцаалт бүртгэв");
  await expect(page.getByTestId("order-activity")).toContainText(email);

  // Phase 9: shipped / delivered / refund emails are queued; the seed-style buyer address
  // (@example.com) is never mailed, and the log says so instead of claiming a send.
  const emails = page.getByTestId("admin-emails");
  for (const kind of ["Захиалгын баталгаажуулалт", "Хүргэлтэд гарсан", "Хүргэгдсэн", "Буцаалт"]) await expect(emails).toContainText(kind);
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId("admin-emails").getByText("Хүлээгдэж буй")).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId("admin-emails")).toContainText("туршилтын хаяг");
  await expect(page.getByTestId("order-activity")).not.toContainText("Имэйл илгээв");

  // Finance CSV includes the order with fees and the refund.
  const csv = await page.request.get("/admin/finance/export");
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const body = await csv.text();
  const line = body.split("\r\n").find((l) => l.startsWith(`ORD-${orderId},`));
  expect(line).toBeTruthy();
  expect(line!.split(",").slice(4, 10)).toEqual(["94000", "940", "93060", "110", "10000", "82950"]); // 50₮ + (2 receipts + 1 return) × 20₮
});

test("admin: inline stock edit and a new product", async ({ page }, info) => {
  const email = await signUp(page, `${info.project.name}-admin2`, "/account");
  await makeAdmin(email);

  // Inventory: change a stock value, then put it back.
  await page.goto("/admin/inventory?q=Манхан");
  const input = page.locator("[data-testid^=stock-]").first();
  const original = await input.inputValue();
  const testid = (await input.getAttribute("data-testid"))!;
  await input.fill(String(Number(original) + 7));
  await input.press("Enter");
  await expect(page.getByText("хадгалагдлаа").first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId(testid)).toHaveValue(String(Number(original) + 7));
  await page.getByTestId(testid).fill(original);
  await page.getByTestId(testid).press("Enter");
  await expect(page.getByText("хадгалагдлаа").first()).toBeVisible();

  // New product (draft): validation first, then save → edit page.
  const slug = `zz-e2e-${RUN}-${info.project.name}`;
  await page.goto("/admin/products/new");
  await page.getByTestId("product-save").click();
  await expect(page.getByText("Нэрээ оруулна уу.")).toBeVisible();
  await page.getByLabel("Нэр", { exact: true }).fill("Е2Е тест сандал");
  await page.getByLabel("Slug (URL)").fill(slug);
  await page.getByLabel("Ангилал").selectOption({ index: 1 });
  await page.getByLabel("1-р SKU").fill(`ZZ-E2E-${RUN}-${info.project.name}`.toUpperCase().slice(0, 40));
  await page.getByLabel("1-р үнэ").fill("125000");
  await page.getByLabel("1-р нөөц").fill("4");
  await page.getByRole("button", { name: /AI-аар бичих/ }).click();
  await expect(page.getByLabel("Тайлбар", { exact: true })).not.toHaveValue("");
  await page.getByTestId("product-save").click();
  await expect(page).toHaveURL(/\/admin\/products\/\d+$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Е2Е тест сандал" })).toBeVisible();

  // Same slug again → clear error.
  await page.goto("/admin/products/new");
  await page.getByLabel("Нэр", { exact: true }).fill("Давхар");
  await page.getByLabel("Slug (URL)").fill(slug);
  await page.getByLabel("Ангилал").selectOption({ index: 1 });
  await page.getByLabel("1-р SKU").fill(`ZZ-DUP-${RUN}`.slice(0, 40));
  await page.getByLabel("1-р үнэ").fill("1000");
  await page.getByTestId("product-save").click();
  await expect(page.getByText("Энэ slug өөр бараанд ашиглагдсан байна.").first()).toBeVisible();
});
