// Single source for brand + commerce constants (E3, D2, D3, D4).

export const STORE_NAME = "Maison";
export const STORE_TAGLINE = "Амьдралд зориулсан эд зүйлс";

/**
 * Customer support contacts (order help block). Fill in before launch (production
 * checklist); while null the UI only tells customers to quote their ORD- number.
 */
export const SUPPORT_EMAIL: string | null = null;
export const SUPPORT_PHONE: string | null = null;

export const CURRENCY = "mnt" as const;
export const LOCALE = "mn-MN";

/** "Gifts under X" (D2) */
export const GIFT_THRESHOLD_MNT = 150_000;

/** Shipping (D3, D4). All amounts are whole MNT, VAT included (B3). */
export const FREE_SHIPPING_THRESHOLD_MNT = 300_000;
export const SHIPPING_RATES_MNT = {
  standard: 5_000, // Улаанбаатар, 1–3 хоног
  express: 15_000, // Улаанбаатар, тэр өдөртөө
  rural: 15_000, // Аймгийн төв, 3–7 хоног
} as const;
export type ShippingMethod = keyof typeof SHIPPING_RATES_MNT;

/** VAT (B2): included in prices; tax = total / 11. Toggle off if not a VAT payer. */
export const VAT_ENABLED = true;
export const VAT_RATE = 0.1;

/** Verify.MN QPay limits (docs, OpenAPI 1.42.0). */
export const QPAY_MIN_AMOUNT_MNT = 100;
export const QPAY_MAX_AMOUNT_MNT = 100_000_000;
/** Payee name shown in the customer's bank app. */
export const QPAY_PAYEE_DISPLAY_NAME = "БАТУ МАЙНД";

/**
 * Verify.MN 1 % plan (docs/qpay-terms.md, 2026-12-18): the bank account receives 99 %;
 * QPay keeps 1 %; Verify.MN takes 50 ₮ from the project balance per paid invoice.
 * eBarimt: 20 ₮ per receipt and per return (docs/ebarimt-receipt.md).
 */
export const QPAY_FEE_RATE = 0.01;
export const VERIFY_FEE_PER_PAID_INVOICE_MNT = 50;
export const EBARIMT_FEE_MNT = 20;

/** Stock hold while waiting for payment (C1). */
export const STOCK_HOLD_MINUTES = 30;
