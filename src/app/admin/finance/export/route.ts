import { getSessionUser, isAdmin } from "@/lib/auth/session";
import { csvCell, parseRange } from "@/lib/finance";
import { ORDER_STATUS_LABEL } from "@/lib/order-status";
import { financeRows } from "@/server/admin";

const HEADER = [
  "Захиалга",
  "QPay invoiceId",
  "Төлсөн огноо (УБ)",
  "Төлөв",
  "Дүн",
  "QPay шимтгэл (1%)",
  "Данс руу орсон",
  "Verify.MN зардал (үлдэгдлээс)",
  "Буцаасан",
  "Цэвэр",
  "eBarimt ДДТД",
  "НӨАТ",
];

/** C5 finance export. Admin only; same 404 as the pages for everyone else. */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user || !(await isAdmin(user.id))) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  const { from, to } = parseRange(url.searchParams.get("from"), url.searchParams.get("to"));
  const rows = await financeRows(from, to);
  const fmt = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ulaanbaatar", dateStyle: "short", timeStyle: "short" });
  const lines = [HEADER.map(csvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [r.order, r.invoiceId, fmt.format(new Date(r.paidAt)), ORDER_STATUS_LABEL[r.status] ?? r.status, r.amount, r.qpayFee, r.toBank, r.verifyFee, r.refunded, r.net, r.ddtd, r.vat]
        .map(csvCell)
        .join(","),
    );
  }
  // BOM so Excel opens the Cyrillic text as UTF-8.
  return new Response(`\uFEFF${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="maison-finance-${from}_${to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
