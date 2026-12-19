/** Date range helpers for the finance report (Ulaanbaatar calendar days, inclusive). */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_RANGE_DAYS = 366;

export function ubToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ulaanbaatar" }).format(now);
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function valid(day: unknown): day is string {
  return typeof day === "string" && DAY.test(day) && !Number.isNaN(new Date(`${day}T00:00:00Z`).getTime());
}

/** Defaults to the last 30 days; clamps reversed or over-long ranges. */
export function parseRange(from: unknown, to: unknown, now = new Date()): { from: string; to: string } {
  const end = valid(to) ? to : ubToday(now);
  let start = valid(from) ? from : addDays(end, -29);
  if (start > end) start = end;
  if ((new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()) / 86_400_000 >= MAX_RANGE_DAYS) start = addDays(end, -(MAX_RANGE_DAYS - 1));
  return { from: start, to: end };
}

/** RFC 4180 cell; text that a spreadsheet would run as a formula is neutralised. */
export function csvCell(v: string | number): string {
  if (typeof v === "number") return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
