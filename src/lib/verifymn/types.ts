// Verify.MN QPay + eBarimt shapes (docs: verify.mn/docs/qpay-invoice.md, qpay-status.md,
// errors.md; OpenAPI 1.42.0, re-checked 2026-12-18). Base URL https://api.verify.mn.

export type QpayInvoiceStatus = "OPEN" | "PAID" | "EXPIRED";

export type QpayBankUrl = { name: string; logo: string; link: string };

/** POST /qpay/invoices → 201 */
export type CreatedInvoice = {
  invoiceId: string;
  status: QpayInvoiceStatus;
  amount: number;
  description: string;
  qrText: string;
  qrImage: string; // base64 PNG
  urls: QpayBankUrl[];
  expiresAt: string; // ISO, 24 h after creation
};

/** GET /qpay/invoices/{invoiceId} → 200 */
export type InvoiceState = {
  invoiceId: string;
  status: QpayInvoiceStatus;
  amount: number;
  description: string;
  paidAt: string | null;
  expiresAt: string;
};

/** Body is sent byte-identical on retries (errors.md: same content, same field order). */
export type CreateInvoiceBody = { amount: number; description: string; callbackUrl?: string };

/**
 * POST /ebarimt/receipts body (ebarimt-receipt.md, OpenAPI 1.42.0). amount is VAT-included;
 * Σ items qty×unitPrice must equal amount (else 400 VALIDATION_FAILED). Omit customerRegNo
 * for a consumer receipt. paymentCode defaults to BANK_TRANSFER.
 */
export type ReceiptItem = { name: string; qty: number; unitPrice: number };
export type IssueReceiptBody = {
  amount: number;
  name?: string;
  items?: ReceiptItem[];
  customerRegNo?: string;
  consumerNo?: string;
  paymentCode?: "BANK_TRANSFER" | "BANK_TRANSFER_QPAY" | "PAYMENT_CARD" | "CASH";
};

/**
 * POST /ebarimt/receipts → 201. lottery/qrData come once; a replay with the same key returns
 * them as null. They must not be stored (docs) — show them to the customer and drop them.
 */
export type IssuedReceipt = {
  ddtd: string;
  status: "ISSUED";
  amount: number;
  vat: number;
  lottery: string | null; // none on business receipts
  qrData: string | null;
  date: string;
};

export interface VerifyClient {
  readonly mode: "live" | "mock";
  /** Retries are the caller's job; pass the exact same key and body. */
  createInvoice(body: CreateInvoiceBody, idempotencyKey: string, opts?: { timeoutMs?: number }): Promise<CreatedInvoice>;
  getInvoice(invoiceId: string, opts?: { timeoutMs?: number }): Promise<InvoiceState>;
  /** `body` is the serialized JSON (serializeReceiptBody), so retries are byte-identical. */
  issueReceipt(body: string, idempotencyKey: string, opts?: { timeoutMs?: number }): Promise<IssuedReceipt>;
  /** DELETE /ebarimt/receipts/{ddtd} → RETURNED. Whole receipt only. */
  returnReceipt(ddtd: string, opts?: { timeoutMs?: number }): Promise<{ ddtd: string; status: "RETURNED" }>;
}

/** Codes documented in errors.md for QPay/eBarimt. */
export type VerifyErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHORIZED"
  | "INSUFFICIENT_BALANCE"
  | "SCOPE_NOT_ALLOWED"
  | "RESTRICTED"
  | "IP_NOT_ALLOWED"
  | "SERVICE_DISABLED"
  | "NOT_FOUND"
  | "SETTINGS_INCOMPLETE"
  | "ALREADY_RETURNED"
  | "IDEMPOTENCY_IN_PROGRESS"
  | "IDEMPOTENCY_CONFLICT"
  | "ACCOUNT_FROZEN"
  | "THIRD_PARTY"
  | "RESULT_UNKNOWN"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "UNAVAILABLE"
  | "QUEUE_UNAVAILABLE"
  // Ours: no HTTP response at all.
  | "TIMEOUT"
  | "NETWORK"
  | "UNKNOWN";
