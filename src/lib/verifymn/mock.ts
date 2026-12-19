// VERIFY_MN_MODE=mock: fake QPay invoices in Postgres (dev, tests, preview demos).
// Mirrors the documented live behaviour: Idempotency-Key replay returns the same invoice,
// same key + different body → 422 IDEMPOTENCY_CONFLICT, invoices expire after 24 h.
// The production guard in env.ts forbids this mode on VERCEL_ENV=production.
import { randomBytes, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { mockEbarimtReceipts, mockQpayInvoices } from "@/db/schema";
import { VerifyError } from "./errors";
import { serializeInvoiceBody } from "./live";
import type { CreateInvoiceBody, CreatedInvoice, InvoiceState, IssueReceiptBody, IssuedReceipt, VerifyClient } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A tiny valid 1×1 PNG: the pay page shows the "Демо" QR placeholder instead. */
const PLACEHOLDER_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

function toState(r: typeof mockQpayInvoices.$inferSelect): InvoiceState {
  const expired = r.status === "OPEN" && r.expiresAt.getTime() < Date.now();
  return {
    invoiceId: r.invoiceId,
    status: expired ? "EXPIRED" : (r.status as InvoiceState["status"]),
    amount: r.amountMnt,
    description: r.description,
    paidAt: r.paidAt?.toISOString() ?? null,
    expiresAt: r.expiresAt.toISOString(),
  };
}

export function createMockClient(db: Db): VerifyClient {
  return {
    mode: "mock",
    async createInvoice(body: CreateInvoiceBody, idempotencyKey: string): Promise<CreatedInvoice> {
      if (!Number.isInteger(body.amount) || body.amount < 100 || body.amount > 100_000_000 || !body.description || body.description.length > 100) {
        throw new VerifyError(400, "VALIDATION_FAILED", "mock: invalid body");
      }
      const requestBody = serializeInvoiceBody(body);
      const [inserted] = await db
        .insert(mockQpayInvoices)
        .values({
          invoiceId: `mock-${randomUUID()}`,
          idempotencyKey,
          requestBody,
          amountMnt: body.amount,
          description: body.description,
          callbackUrl: body.callbackUrl ?? null,
          expiresAt: new Date(Date.now() + DAY_MS),
        })
        .onConflictDoNothing({ target: mockQpayInvoices.idempotencyKey })
        .returning();
      const row = inserted ?? (await db.select().from(mockQpayInvoices).where(eq(mockQpayInvoices.idempotencyKey, idempotencyKey)))[0];
      if (!row) throw new VerifyError(500, "INTERNAL_ERROR", "mock: lost invoice");
      if (row.requestBody !== requestBody) throw new VerifyError(422, "IDEMPOTENCY_CONFLICT", "mock: same key, different body");
      const s = toState(row);
      return {
        invoiceId: s.invoiceId,
        status: s.status,
        amount: s.amount,
        description: s.description,
        qrText: `MOCK-QPAY:${row.invoiceId}:${row.amountMnt}`,
        qrImage: PLACEHOLDER_PNG,
        urls: [{ name: "Демо банк", logo: "", link: `#mock-${row.invoiceId}` }],
        expiresAt: s.expiresAt,
      };
    },
    async getInvoice(invoiceId: string): Promise<InvoiceState> {
      const [row] = await db.select().from(mockQpayInvoices).where(eq(mockQpayInvoices.invoiceId, invoiceId));
      if (!row) throw new VerifyError(404, "NOT_FOUND", "mock: invoice not found");
      return toState(row);
    },

    // eBarimt: replay → same receipt with lottery/qrData null; different body → 422.
    async issueReceipt(body: string, idempotencyKey: string): Promise<IssuedReceipt> {
      const b = validateReceipt(body);
      const [inserted] = await db
        .insert(mockEbarimtReceipts)
        .values({ idempotencyKey, requestBody: body, ddtd: mockDdtd(), amount: b.amount, vat: round2(b.amount / 11), business: !!b.customerRegNo })
        .onConflictDoNothing({ target: mockEbarimtReceipts.idempotencyKey })
        .returning();
      const row = inserted ?? (await db.select().from(mockEbarimtReceipts).where(eq(mockEbarimtReceipts.idempotencyKey, idempotencyKey)))[0];
      if (!row) throw new VerifyError(500, "INTERNAL_ERROR", "mock: lost receipt");
      if (row.requestBody !== body) throw new VerifyError(422, "IDEMPOTENCY_CONFLICT", "mock: same key, different body");
      const first = !!inserted;
      return {
        ddtd: row.ddtd,
        status: "ISSUED",
        amount: row.amount,
        vat: row.vat,
        lottery: first && !row.business ? `ДЕМО ${row.ddtd.slice(-8)}` : null,
        qrData: first ? `MOCK-EBARIMT:${row.ddtd}` : null,
        date: row.createdAt.toISOString().replace("T", " ").slice(0, 19),
      };
    },
    async returnReceipt(ddtd: string) {
      const [row] = await db.select().from(mockEbarimtReceipts).where(eq(mockEbarimtReceipts.ddtd, ddtd));
      if (!row) throw new VerifyError(404, "NOT_FOUND", "mock: receipt not found");
      const [upd] = await db
        .update(mockEbarimtReceipts)
        .set({ status: "RETURNED" })
        .where(sql`${mockEbarimtReceipts.ddtd} = ${ddtd} AND ${mockEbarimtReceipts.status} = 'ISSUED'`)
        .returning();
      if (!upd) throw new VerifyError(409, "ALREADY_RETURNED", "mock: already returned");
      return { ddtd, status: "RETURNED" as const };
    },
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const mockDdtd = () => Array.from(randomBytes(33), (x) => String(x % 10)).join("");

/** Same checks the docs list for 400 VALIDATION_FAILED. */
function validateReceipt(body: string): IssueReceiptBody {
  const fail = (why: string) => new VerifyError(400, "VALIDATION_FAILED", `mock: ${why}`);
  let b: IssueReceiptBody;
  try {
    b = JSON.parse(body) as IssueReceiptBody;
  } catch {
    throw fail("bad json");
  }
  if (!(typeof b.amount === "number" && b.amount > 0 && b.amount <= 1_000_000_000)) throw fail("amount");
  if (b.customerRegNo !== undefined && !/^\d{7}$/.test(b.customerRegNo)) throw fail("customerRegNo");
  if (b.consumerNo !== undefined && !/^\d{8}$/.test(b.consumerNo)) throw fail("consumerNo");
  if (b.items) {
    if (b.items.length < 1 || b.items.length > 100) throw fail("items count");
    for (const i of b.items) if (!i.name || i.name.length > 200 || !(i.qty > 0) || !(i.unitPrice >= 0)) throw fail("item");
    const sum = round2(b.items.reduce((n, i) => n + i.qty * i.unitPrice, 0));
    if (sum !== round2(b.amount)) throw fail("line totals do not match amount");
  } else if (!b.name || b.name.length > 200) {
    throw fail("name");
  }
  return b;
}

/** Simulates the customer paying in their bank app. Returns the invoice, or null. */
export async function payMockInvoice(db: Db, invoiceId: string, amountMnt?: number) {
  const [row] = await db
    .update(mockQpayInvoices)
    .set({ status: "PAID", paidAt: sql`now()`, ...(amountMnt !== undefined ? { amountMnt } : {}) })
    .where(sql`${mockQpayInvoices.invoiceId} = ${invoiceId} AND ${mockQpayInvoices.status} = 'OPEN' AND ${mockQpayInvoices.expiresAt} > now()`)
    .returning();
  return row ?? null;
}
