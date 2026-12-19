/**
 * Phase 2 exit criteria: a user without rights cannot reach /admin or another user's order.
 * Needs a running app (E2E_BASE_URL, e.g. http://localhost:3200) and DATABASE_URL in .env.local.
 * Creates two throwaway users (@example.com), cleans them up afterwards.
 */
import { config } from "dotenv";
import { eq, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authUsers } from "@/db/auth-schema";
import { createDb, schema } from "@/db/client";

config({ path: ".env.local", quiet: true });

const BASE = process.env.E2E_BASE_URL;
const RUN = `${Date.now()}`;
const EMAIL_PREFIX = "authz-";
const d = BASE ? describe : describe.skip;

type Session = { cookie: string; userId: string; email: string };

async function signUp(label: string): Promise<Session> {
  const email = `${EMAIL_PREFIX}${label}-${RUN}@example.com`;
  const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE! },
    body: JSON.stringify({ name: `Authz ${label}`, email, password: `Pw-${crypto.randomUUID()}` }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { user: { id: string } };
  // __Secure- cookies are not replayed over http by fetch; forward them explicitly.
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  expect(cookie).toContain("session_token");
  return { cookie, userId: body.user.id, email };
}

const get = (path: string, s?: Session) =>
  fetch(`${BASE}${path}`, { redirect: "manual", headers: s ? { cookie: s.cookie } : {} });

const NOT_FOUND_TEXT = "Энэ өрөө хоосон байна";
// Rendered only by the dashboard page after requireAdmin(). The admin layout is a static shell
// (nav labels such as «Хяналтын самбар» appear for any signed-in visitor), so test for data.
const ADMIN_DATA = 'data-testid="kpi-revenue"';

d("authorization (phase 2)", () => {
  const db = createDb(process.env.DATABASE_URL!);
  let a: Session;
  let b: Session;
  let bOrderId: number;

  beforeAll(async () => {
    a = await signUp("a");
    b = await signUp("b");
    const [order] = await db
      .insert(schema.orders)
      .values({
        userId: b.userId,
        email: b.email,
        phone: "99000000",
        status: "paid",
        subtotalMnt: 59_000,
        shippingMnt: 5_000,
        totalMnt: 64_000,
        taxMnt: Math.round(64_000 / 11),
        shippingAddress: { name: "B", phone: "99000000", province: "Улаанбаатар", district: "Хан-Уул", khoroo: "1-р хороо", detail: "Тест" },
      })
      .returning({ id: schema.orders.id });
    bOrderId = order.id;
    await db.insert(schema.orderItems).values({ orderId: bOrderId, name: "AUTHZ-SECRET-ITEM", sku: "TEST", unitPriceMnt: 59_000, qty: 1 });
  });

  afterAll(async () => {
    await db.delete(schema.orders).where(eq(schema.orders.id, bOrderId));
    // Test users only (data rows; the neon_auth schema itself is never altered).
    await db.delete(authUsers).where(like(authUsers.email, `${EMAIL_PREFIX}%@example.com`));
    await db.$client.end();
  });

  it("redirects anonymous visitors with a safe ?next=", async () => {
    const res = await get("/admin");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("/auth/sign-in?next=%2Fadmin");
  });

  it("hides /admin from a signed-in non-admin", async () => {
    const res = await get("/admin", a);
    const html = await res.text();
    expect(html).not.toContain(ADMIN_DATA);
    expect(html).toContain(NOT_FOUND_TEXT);
  });

  it("shows /admin once the role is admin (read fresh from the DB)", async () => {
    await db.update(authUsers).set({ role: "admin" }).where(eq(authUsers.id, a.userId));
    try {
      const html = await (await get("/admin", a)).text();
      expect(html).toContain(ADMIN_DATA);
    } finally {
      await db.update(authUsers).set({ role: "user" }).where(eq(authUsers.id, a.userId));
    }
    const html = await (await get("/admin", a)).text();
    expect(html).not.toContain(ADMIN_DATA);
    expect(html).toContain(NOT_FOUND_TEXT);
  });

  it("lets the owner open their order", async () => {
    const html = await (await get(`/account/orders/${bOrderId}`, b)).text();
    expect(html).toContain("AUTHZ-SECRET-ITEM");
  });

  it("does not let another user open it (by id or ORD- number)", async () => {
    for (const path of [`/account/orders/${bOrderId}`, `/account/orders/ORD-${bOrderId}`]) {
      const html = await (await get(path, a)).text();
      expect(html).not.toContain("AUTHZ-SECRET-ITEM");
      expect(html).toContain(NOT_FOUND_TEXT);
    }
  });

  it("does not leak seed orders that have no owner", async () => {
    const html = await (await get("/account/orders/1001", a)).text();
    expect(html).toContain(NOT_FOUND_TEXT);
  });

  it("deleting a user keeps the order with user_id = NULL (FK SET NULL)", async () => {
    await db.delete(authUsers).where(eq(authUsers.id, b.userId));
    const [row] = await db
      .select({ userId: schema.orders.userId })
      .from(schema.orders)
      .where(eq(schema.orders.id, bOrderId));
    expect(row.userId).toBeNull();
    const [{ n }] = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM orders WHERE id = ${bOrderId}`).then((r) => r.rows);
    expect(n).toBe(1);
  });
});
