import type { VerifyErrorCode } from "./types";

/**
 * Retry rules from errors.md («Дахин илгээх дүрэм»):
 * - 5xx or no response → resend with the same Idempotency-Key and the same body;
 * - 409 IDEMPOTENCY_IN_PROGRESS, 424, 429 → wait a little, resend the same request;
 * - other 4xx → fix the request; resending will not help.
 */
export class VerifyError extends Error {
  readonly status: number; // 0 = no response
  readonly code: VerifyErrorCode;
  constructor(status: number, code: VerifyErrorCode, message: string) {
    super(message);
    this.name = "VerifyError";
    this.status = status;
    this.code = code;
  }
  get retryable(): boolean {
    if (this.status === 0 || this.status >= 500) return true;
    return this.status === 409 ? this.code === "IDEMPOTENCY_IN_PROGRESS" : this.status === 424 || this.status === 429;
  }
  /** The shop cannot take payments until the owner fixes the Verify.MN account. */
  get needsOwner(): boolean {
    return (
      this.code === "INSUFFICIENT_BALANCE" ||
      this.code === "SETTINGS_INCOMPLETE" ||
      this.code === "UNAUTHORIZED" ||
      this.code === "SCOPE_NOT_ALLOWED" ||
      this.code === "IP_NOT_ALLOWED" ||
      this.code === "SERVICE_DISABLED" ||
      this.code === "RESTRICTED" ||
      this.code === "ACCOUNT_FROZEN"
    );
  }
  /** Safe for logs and payment_events.error: no keys, no bodies. */
  toLog(): string {
    return `${this.code}${this.status ? ` (${this.status})` : ""}`;
  }
}

export const isVerifyError = (e: unknown): e is VerifyError => e instanceof VerifyError;
