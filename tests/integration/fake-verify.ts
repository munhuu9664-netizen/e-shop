// In-memory Verify.MN stand-in for integration tests: scriptable failures, documented
// idempotency (same key + same body → same invoice; different body → 422).
import { VerifyError } from "@/lib/verifymn/errors";
import { serializeInvoiceBody } from "@/lib/verifymn/live";
import type { CreateInvoiceBody, CreatedInvoice, InvoiceState, IssuedReceipt, VerifyClient } from "@/lib/verifymn/types";

type Inv = InvoiceState & { key: string; body: string };
/** "timeout-after-create": Verify created the invoice but the response never arrived. */
type Fault = VerifyError | "timeout-after-create";

export class FakeVerify implements VerifyClient {
  readonly mode = "live" as const;
  invoices = new Map<string, Inv>();
  createCalls: { key: string; body: string }[] = [];
  getCalls = 0;
  createFaults: Fault[] = [];
  getFault: VerifyError | null = null;
  private n = 0;

  async createInvoice(body: CreateInvoiceBody, key: string): Promise<CreatedInvoice> {
    const raw = serializeInvoiceBody(body);
    this.createCalls.push({ key, body: raw });
    const fault = this.createFaults.shift();
    if (fault instanceof VerifyError) throw fault;
    let inv = [...this.invoices.values()].find((i) => i.key === key);
    if (inv && inv.body !== raw) throw new VerifyError(422, "IDEMPOTENCY_CONFLICT", "different body");
    if (!inv) {
      inv = {
        invoiceId: `fake-${++this.n}-${Date.now()}`,
        status: "OPEN",
        amount: body.amount,
        description: body.description,
        paidAt: null,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        key,
        body: raw,
      };
      this.invoices.set(inv.invoiceId, inv);
    }
    if (fault === "timeout-after-create") throw new VerifyError(0, "TIMEOUT", "timeout");
    return { ...inv, qrText: "QR", qrImage: "", urls: [] };
  }

  async getInvoice(invoiceId: string): Promise<InvoiceState> {
    this.getCalls++;
    if (this.getFault) throw this.getFault;
    const inv = this.invoices.get(invoiceId);
    if (!inv) throw new VerifyError(404, "NOT_FOUND", "not found");
    return { invoiceId: inv.invoiceId, status: inv.status, amount: inv.amount, description: inv.description, paidAt: inv.paidAt, expiresAt: inv.expiresAt };
  }

  // ---- eBarimt -----------------------------------------------------------------
  receipts = new Map<string, { key: string; body: string; ddtd: string; amount: number; business: boolean; status: "ISSUED" | "RETURNED" }>();
  issueCalls: { key: string; body: string }[] = [];
  returnCalls: string[] = [];
  /** "unknown-after-issue": the receipt was issued but we got RESULT_UNKNOWN. */
  issueFaults: (VerifyError | "unknown-after-issue")[] = [];
  returnFaults: VerifyError[] = [];

  async issueReceipt(body: string, key: string): Promise<IssuedReceipt> {
    this.issueCalls.push({ key, body });
    const fault = this.issueFaults.shift();
    if (fault instanceof VerifyError) throw fault;
    const b = JSON.parse(body) as { amount: number; customerRegNo?: string; items?: { qty: number; unitPrice: number }[] };
    if (b.items && b.items.reduce((n, i) => n + i.qty * i.unitPrice, 0) !== b.amount) throw new VerifyError(400, "VALIDATION_FAILED", "line totals");
    let r = this.receipts.get(key);
    if (r && r.body !== body) throw new VerifyError(422, "IDEMPOTENCY_CONFLICT", "different body");
    const first = !r;
    if (!r) {
      r = { key, body, ddtd: `${Date.now()}${++this.n}`.padStart(33, "0"), amount: b.amount, business: !!b.customerRegNo, status: "ISSUED" };
      this.receipts.set(key, r);
    }
    if (fault === "unknown-after-issue") throw new VerifyError(424, "RESULT_UNKNOWN", "unknown");
    return {
      ddtd: r.ddtd,
      status: "ISSUED",
      amount: r.amount,
      vat: Math.round((r.amount / 11) * 100) / 100,
      lottery: first && !r.business ? `AB ${r.ddtd.slice(-8)}` : null,
      qrData: first ? `QR-${r.ddtd}` : null,
      date: "2026-12-18 12:00:00",
    };
  }

  async returnReceipt(ddtd: string) {
    this.returnCalls.push(ddtd);
    const fault = this.returnFaults.shift();
    if (fault) throw fault;
    const r = [...this.receipts.values()].find((x) => x.ddtd === ddtd);
    if (!r) throw new VerifyError(404, "NOT_FOUND", "not found");
    if (r.status === "RETURNED") throw new VerifyError(409, "ALREADY_RETURNED", "already");
    r.status = "RETURNED";
    return { ddtd, status: "RETURNED" as const };
  }

  issuedReceipts() {
    return [...this.receipts.values()].filter((r) => r.status === "ISSUED");
  }

  pay(invoiceId: string, amount?: number) {
    const inv = this.invoices.get(invoiceId)!;
    inv.status = "PAID";
    inv.paidAt = new Date().toISOString();
    if (amount !== undefined) inv.amount = amount;
  }
}
