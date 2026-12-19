/**
 * Phase 4: guest bag → sign-up keeps it; signed-out guest bag → sign-in merges duplicates
 * (2 + 2 = 4); wishlist add/remove; compare tray → table. Creates one @example.com user
 * and deletes it afterwards.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { inArray } from "drizzle-orm";
import { authUsers } from "@/db/auth-schema";
import { createDb } from "@/db/client";

config({ path: ".env.local", quiet: true });
const EMAIL_PREFIX = "cart-e2e-";
const created: string[] = []; // this worker's users only: projects run in parallel workers
// Neon Auth sign-up took up to ~8 s under parallel test load (measured from a trace).
const AUTH_TIMEOUT = 30_000;

test.afterAll(async () => {
  if (!created.length) return;
  const db = createDb(process.env.DATABASE_URL!);
  await db.delete(authUsers).where(inArray(authUsers.email, created));
  await db.$client.end();
});

const count = (page: Page) => page.getByTestId("cart-count");

/** Clicks a control backed by a server action and waits for the action's response. */
async function clickAndSave(page: Page, target: Locator) {
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);
  await target.click();
  const res = await saved;
  expect(res.status()).toBe(200);
  // Headers can arrive before the action has finished; wait for the whole body.
  await res.finished();
}

async function addMerinoM(page: Page, qty = 1) {
  await page.goto("/products/merino-crew-sweater");
  await page.getByRole("button", { name: "M", exact: true }).click();
  for (let i = 1; i < qty; i++) await page.getByRole("button", { name: "Нэмэх" }).first().click();
  // The line shows optimistically at once; wait for the server action itself before
  // leaving the page, or a full navigation would abort it.
  await clickAndSave(page, page.getByRole("button", { name: /Сагсанд нэмэх/ }));
  const drawer = page.getByRole("dialog", { name: "Таны сагс" });
  await expect(drawer.getByTestId("cart-line")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
}

test("guest bag survives sign-up and merges on sign-in", async ({ page }, info) => {
  const email = `${EMAIL_PREFIX}${info.project.name}-${Date.now()}@example.com`;
  const password = `Pw-${crypto.randomUUID()}`;
  created.push(email);

  // 1. Guest adds one.
  await addMerinoM(page);
  await expect(count(page)).toHaveText("1");

  // 2. Sign up → the guest bag becomes the user's bag.
  await page.goto("/auth/sign-up?next=%2Fcart");
  await page.getByLabel("Нэр").fill("Cart E2E");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Бүртгэл үүсгэх" }).click();
  await expect(page).toHaveURL(/\/cart$/, { timeout: AUTH_TIMEOUT });
  await expect(page.getByRole("main").getByTestId("cart-line")).toHaveCount(1);
  await expect(count(page)).toHaveText("1");

  // 3. Increase to 2 while signed in (server action on the user's cart).
  await clickAndSave(page, page.getByRole("main").getByRole("button", { name: "Нэмэх" }));
  await expect(count(page)).toHaveText("2");

  // 4. Sign out → empty guest bag.
  await page.context().clearCookies();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Сагс" })).toBeVisible();
  await expect(count(page)).toHaveCount(0);

  // 5. Guest adds 2 of the same variant.
  await addMerinoM(page, 2);
  await expect(count(page)).toHaveText("2");

  // 6. Sign in → 2 + 2 = 4 in one line.
  await page.goto("/auth/sign-in?next=%2Fcart");
  await page.getByLabel("Имэйл").fill(email);
  await page.getByLabel("Нууц үг").fill(password);
  await page.getByRole("button", { name: "Нэвтрэх", exact: true }).click();
  await expect(page).toHaveURL(/\/cart$/, { timeout: AUTH_TIMEOUT });
  await expect(page.getByRole("main").getByTestId("cart-line")).toHaveCount(1);
  await expect(count(page)).toHaveText("4");

  // Removing empties the bag (optimistic, then confirmed by the server).
  await clickAndSave(page, page.getByRole("main").getByRole("button", { name: /хасах$/ }));
  await expect(page.getByText("Сагс хоосон байна")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Сагс хоосон байна")).toBeVisible();

  // Wishlist: save from the product page, see it, remove it.
  await page.goto("/products/dune-stoneware-vase");
  await clickAndSave(page, page.getByRole("button", { name: "Хадгалах", exact: true }));
  await expect(page.getByRole("button", { name: "Хадгалсан" })).toBeVisible();
  await page.goto("/wishlist");
  await expect(page.getByTestId("wishlist-item")).toHaveCount(1);
  await page.getByRole("button", { name: "Хадгалснаас хасах" }).click();
  await expect(page.getByText("Хадгалсан бараа алга")).toBeVisible();
});

test("anonymous wishlist click asks to sign in", async ({ page }) => {
  await page.goto("/products/dune-stoneware-vase");
  await page.getByRole("button", { name: "Хадгалах", exact: true }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in\?next=%2Fproducts%2Fdune-stoneware-vase/);
});

test("compare tray collects products and opens the table", async ({ page }) => {
  for (const slug of ["dune-stoneware-vase", "terra-vase-trio"]) {
    await page.goto(`/products/${slug}`);
    await page.getByRole("button", { name: "Харьцуулах", exact: true }).click();
  }
  const tray = page.getByRole("complementary", { name: "Харьцуулах жагсаалт" });
  await tray.getByRole("link", { name: /Харьцуулах \(2\)/ }).click();
  await expect(page).toHaveURL(/\/compare\?p=dune-stoneware-vase,terra-vase-trio/);
  await expect(page.getByRole("columnheader")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Товч дүгнэлт" }).getByText("Демо")).toBeVisible();

  // Fresh visit to /compare without params restores from localStorage.
  await page.goto("/compare");
  await expect(page).toHaveURL(/\/compare\?p=/);
  await expect(page.getByRole("columnheader")).toHaveCount(2);
});
