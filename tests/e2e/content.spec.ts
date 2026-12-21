/**
 * Phase 9: legal drafts, SEO files, error/404 states, and no sideways scrolling at 375 px.
 */
import { expect, test, type Page } from "@playwright/test";

async function expectNoHorizontalScroll(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll, `page is ${scroll}px wide in a ${width}px viewport`).toBeLessThanOrEqual(width);
}

test("legal drafts: reachable from the footer, marked as drafts, metadata set", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator("footer");
  for (const [label, path, heading] of [
    ["Үйлчилгээний нөхцөл", "/legal/terms", "Үйлчилгээний нөхцөл"],
    ["Нууцлалын бодлого", "/legal/privacy", "Нууцлалын бодлого"],
    ["Хүргэлт ба буцаалт", "/legal/shipping-returns", "Хүргэлт ба буцаалт"],
  ] as const) {
    await footer.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("note")).toContainText("хуульчаар хянуулна");
    // Role queries skip the hidden previous page that client navigation keeps around.
    await expect(page.getByRole("navigation", { name: "Хууль эрх зүйн баримт" }).getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    await expect(page).toHaveTitle(new RegExp(`^${label} · Maison$`));
    await expectNoHorizontalScroll(page);
  }
  // The terms carry the AI section; the privacy page says how to delete the account in the UI.
  await page.goto("/legal/terms");
  await expect(page.getByRole("heading", { name: /AI зөвлөх/ })).toBeVisible();
  await page.goto("/legal/privacy");
  await expect(page.getByText("«Бүртгэл устгах»")).toBeVisible();
});

test("robots, sitemap and product structured data", async ({ page, request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /admin");
  expect(robots).toContain("Disallow: /checkout");
  expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/products/merino-crew-sweater</loc>");
  expect(sitemap).toContain("/categories/ceramics</loc>");
  expect(sitemap).not.toContain("/admin");

  await page.goto("/products/merino-crew-sweater");
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent())!);
  expect(ld).toMatchObject({ "@type": "Product", offers: { "@type": "AggregateOffer", priceCurrency: "MNT" } });
  expect(ld.offers.lowPrice).toBeGreaterThan(0);
  await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute("content", /^https?:\/\//);
});

test("unknown product and page show the 404 room", async ({ page }) => {
  // A product is streamed after the static shell (status already 200), so Next marks the
  // not-found result noindex instead; a route that does not exist at all is a real 404.
  await page.goto("/products/does-not-exist-zz");
  await expect(page.getByRole("heading", { name: "Энэ өрөө хоосон байна" })).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  const res = await page.goto("/no-such-page-zz");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Нүүр хуудас руу" })).toBeVisible();
});

test("main storefront pages fit the viewport (no sideways scroll)", async ({ page }) => {
  for (const path of ["/", "/products", "/products/merino-crew-sweater", "/categories/living", "/cart", "/compare", "/search/visual", "/auth/sign-in", "/auth/sign-up"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expectNoHorizontalScroll(page);
  }
});
