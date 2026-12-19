/** What the customer sees of an eBarimt receipt. lottery/qr exist only in the response that issued it. */
export type ReceiptView =
  | { state: "issued"; ddtd: string; business: boolean; amount: number; vat: number; lottery: string | null; qrSrc: string | null }
  | { state: "pending" }
  | { state: "failed" }
  | { state: "not_needed" };
