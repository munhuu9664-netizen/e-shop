/** Whole-tögrög formatting: 245000 → "245,000₮". */
export function formatMnt(amount: number): string {
  return `${Math.round(amount).toLocaleString("en-US")}₮`;
}
