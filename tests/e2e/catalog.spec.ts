/**
 * Phase 3 exit criterion: listing state lives in the URL, so opening the same URL in a
 * fresh tab (new context, no client state) restores identical results, order and chips.
 */
import { expect, test, type Page } from "@playwright/test";

/** Waits for the streamed result grid (or the empty state), then returns product hrefs in display order. */
async function productLinks(page: Page) {
  const region = page.getByRole("region", { name: "Бараа" });
  await expect(region.locator("article").first().or(region.getByText("Таарах бараа олдсонгүй"))).toBeVisible();
  return region.locator("article h3 a").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
}

test("filters and sort restore from the URL in a fresh tab", async ({ page, browser, isMobile }) => {
  await page.goto("/products");

  if (isMobile) {
    await page.getByRole("button", { name: /Шүүлтүүр/ }).click();
    await page.getByRole("dialog").getByRole("link", { name: /Керамик/ }).click();
  } else {
    await page.getByRole("complementary", { name: "Шүүлтүүр" }).getByRole("link", { name: /Керамик/ }).click();
  }
  await expect(page).toHaveURL(/category=ceramics/);

  await page.getByRole("combobox", { name: /Эрэмбэ/ }).or(page.locator("select")).first().selectOption("price-desc");
  await expect(page).toHaveURL(/sort=price-desc/);

  const url = page.url();
  const first = await productLinks(page);
  expect(first).toEqual(["/products/terra-vase-trio", "/products/dune-stoneware-vase", "/products/speckled-mug-set"]);
  await expect(page.getByRole("link", { name: /Керамик/ }).filter({ hasText: "Керамик" }).first()).toBeVisible();

  // Fresh tab: new browser context = no in-memory/client state at all.
  const ctx = await browser.newContext();
  const fresh = await ctx.newPage();
  await fresh.goto(url);
  expect(await productLinks(fresh)).toEqual(first);
  await expect(fresh.locator("select").first()).toHaveValue("price-desc");
  await ctx.close();
});

test("combined filters + paging are URL-addressable", async ({ page }) => {
  await page.goto("/products?category=knitwear&size=XL&inStock=1");
  expect(await productLinks(page)).toEqual(["/products/cable-knit-cardigan"]);

  await page.goto("/products?page=2");
  expect(await productLinks(page)).toHaveLength(3);
  await expect(page.getByRole("navigation", { name: "Хуудаслалт" }).getByRole("link", { name: "2" })).toHaveAttribute("aria-current", "page");
});

test("search box suggests products and submits a full-text search", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) await page.getByRole("button", { name: "Хайх" }).click();
  const box = page.getByRole("combobox", { name: "Бараа хайх" }).locator("visible=true").first();
  await box.fill("ваар");
  await expect(page.getByRole("option", { name: /Манхан чулуун ваар/ })).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/products\?q=/);
  expect(await productLinks(page)).toEqual(expect.arrayContaining(["/products/dune-stoneware-vase", "/products/terra-vase-trio"]));
});

test("product page: size required, colour switch, sold-out size disabled", async ({ page }) => {
  await page.goto("/products/merino-crew-sweater");
  await page.getByRole("button", { name: /Сагсанд нэмэх/ }).click();
  await expect(page.locator("#size-error")).toHaveText("Хэмжээгээ сонгоно уу.");
  await expect(page.getByRole("button", { name: "XL", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Нүүрс" }).click();
  await expect(page.getByText("Өнгө:").locator("..")).toContainText("Нүүрс");
});

test("unknown product → 404 page (kept out of search)", async ({ page }) => {
  const res = await page.goto("/products/does-not-exist");
  await expect(page.getByRole("heading", { name: "Энэ өрөө хоосон байна" })).toBeVisible();
  // Next.js docs (not-found.md): before streaming starts → 404; once the shell has
  // streamed (the shop layout streams cart state) the status stays 200 and Next injects
  // <meta name="robots" content="noindex">. Either way the page must not be indexable.
  if (res?.status() !== 404) {
    expect(res?.status()).toBe(200);
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  }
});
