import { VerifyError } from "./errors";
import type { CreateInvoiceBody, CreatedInvoice, InvoiceState, IssueReceiptBody, IssuedReceipt, VerifyClient, VerifyErrorCode } from "./types";

export const VERIFY_BASE_URL = "https://api.verify.mn";
const DEFAULT_TIMEOUT_MS = 8_000;

/** Live Verify.MN client: plain fetch, Bearer key (no SDK exists). Never logs the key or bodies. */
export function createLiveClient(apiKey: string, baseUrl = VERIFY_BASE_URL): VerifyClient {
  async function call<T>(method: "GET" | "POST" | "DELETE", path: string, opts: { body?: string; idempotencyKey?: string; timeoutMs?: number }): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
          ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
        },
        body: opts.body,
        signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (e) {
      const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new VerifyError(0, timeout ? "TIMEOUT" : "NETWORK", timeout ? "Verify.MN timeout" : "Verify.MN unreachable");
    }
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* non-JSON (proxy error page) */
    }
    if (!res.ok) {
      const err = (json ?? {}) as { code?: string; message?: string };
      throw new VerifyError(res.status, (err.code as VerifyErrorCode) ?? "UNKNOWN", err.message ?? `HTTP ${res.status}`);
    }
    return json as T;
  }

  return {
    mode: "live",
    createInvoice(body: CreateInvoiceBody, idempotencyKey: string, opts) {
      return call<CreatedInvoice>("POST", "/qpay/invoices", { body: serializeInvoiceBody(body), idempotencyKey, timeoutMs: opts?.timeoutMs });
    },
    getInvoice(invoiceId: string, opts) {
      return call<InvoiceState>("GET", `/qpay/invoices/${encodeURIComponent(invoiceId)}`, { timeoutMs: opts?.timeoutMs });
    },
    issueReceipt(body: string, idempotencyKey: string, opts) {
      return call<IssuedReceipt>("POST", "/ebarimt/receipts", { body, idempotencyKey, timeoutMs: opts?.timeoutMs });
    },
    returnReceipt(ddtd: string, opts) {
      return call<{ ddtd: string; status: "RETURNED" }>("DELETE", `/ebarimt/receipts/${encodeURIComponent(ddtd)}`, { timeoutMs: opts?.timeoutMs });
    },
  };
}

/** Fixed field order (same reason as invoices): amount, customer, name|items, paymentCode. */
export function serializeReceiptBody(b: IssueReceiptBody): string {
  const o: Record<string, unknown> = { amount: b.amount };
  if (b.customerRegNo) o.customerRegNo = b.customerRegNo;
  if (b.consumerNo) o.consumerNo = b.consumerNo;
  if (b.items?.length) o.items = b.items.map((i) => ({ name: i.name, qty: i.qty, unitPrice: i.unitPrice }));
  else if (b.name) o.name = b.name;
  if (b.paymentCode) o.paymentCode = b.paymentCode;
  return JSON.stringify(o);
}

/** Fixed field order, so a retry with the same key is byte-identical (errors.md). */
export function serializeInvoiceBody(b: CreateInvoiceBody): string {
  return JSON.stringify(
    b.callbackUrl ? { amount: b.amount, description: b.description, callbackUrl: b.callbackUrl } : { amount: b.amount, description: b.description },
  );
}
