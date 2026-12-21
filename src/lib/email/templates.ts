// Transactional email templates (phase 9): one layout, Mongolian, plain HTML strings.
// Pure functions (no DB, no env) so they are unit-tested and previewable.
// Email clients ignore <style> blocks and CSS variables: inline styles and tables only.
import type { ShippingAddress } from "@/db/schema";
import { STORE_NAME, STORE_TAGLINE, SUPPORT_EMAIL, SUPPORT_PHONE, type ShippingMethod } from "@/lib/constants";
import { formatMnt } from "@/lib/money";
import { SHIPPING_LABELS } from "@/lib/shipping";

export type RenderedEmail = { subject: string; html: string; text: string };

export type OrderEmailItem = { name: string; options: { color?: string | null; size?: string | null }; qty: number; unitPriceMnt: number };

export type OrderEmailData = {
  orderNo: string; // ORD-1042
  customerName: string;
  items: OrderEmailItem[];
  subtotalMnt: number;
  shippingMnt: number;
  totalMnt: number;
  refundedMnt: number;
  address: ShippingAddress;
  shippingMethod: ShippingMethod;
  carrier: string | null;
  trackingNumber: string | null;
  /** Absolute link to the order page (account). */
  orderUrl: string;
  /** Absolute store origin, for the header link. */
  siteUrl: string;
};

// Brand colors (globals.css oklch tokens converted to hex for email clients).
const C = {
  bg: "#f6f1ea",
  card: "#fdfbf8",
  text: "#2f2621",
  muted: "#7a6a5e",
  border: "#e6ddd2",
  espresso: "#221b17",
  caramel: "#b07a45",
};

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]);

const optionText = (o: OrderEmailItem["options"]) => [o.color, o.size].filter(Boolean).join(" · ");
const addressText = (a: ShippingAddress) => [a.detail, a.khoroo, a.district, a.province].filter(Boolean).join(", ");

function supportLines(): { html: string; text: string } {
  const parts = [SUPPORT_EMAIL, SUPPORT_PHONE].filter((x): x is string => Boolean(x));
  if (!parts.length) return { html: "Асуух зүйл байвал энэ имэйлд хариу бичээрэй.", text: "Асуух зүйл байвал энэ имэйлд хариу бичээрэй." };
  return { html: `Тусламж: ${parts.map(escapeHtml).join(" · ")}`, text: `Тусламж: ${parts.join(" · ")}` };
}

function button(href: string, label: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px"><tr><td style="background:${C.espresso};border-radius:999px">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 24px;color:#fff;text-decoration:none;font-size:14px">${escapeHtml(label)}</a>
</td></tr></table>`;
}

/** The single layout every email uses. `body` is trusted HTML built by this module. */
export function layout(opts: { title: string; preheader: string; body: string; siteUrl: string }): string {
  const support = supportLines();
  return `<!DOCTYPE html>
<html lang="mn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(opts.title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};color:${C.text};font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:8px 4px 20px">
<a href="${escapeHtml(opts.siteUrl)}" style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:26px;color:${C.text};text-decoration:none">${escapeHtml(STORE_NAME)}</a>
</td></tr>
<tr><td style="background:${C.card};border:1px solid ${C.border};border-radius:16px;padding:28px 24px;font-size:15px;line-height:1.6">
${opts.body}
</td></tr>
<tr><td style="background:${C.espresso};color:#cfc4b8;border-radius:16px;padding:20px 24px;margin-top:16px;font-size:12px;line-height:1.6">
<div style="font-family:Georgia,serif;font-style:italic;font-size:16px;color:#fff">${escapeHtml(STORE_NAME)}</div>
<div>${escapeHtml(STORE_TAGLINE)}</div>
<div style="margin-top:8px">${support.html}</div>
</td></tr>
</table></td></tr></table></body></html>`;
}

function heading(text: string, sub?: string) {
  return `<h1 style="margin:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:24px;line-height:1.3">${escapeHtml(text)}</h1>${
    sub ? `<p style="margin:0 0 16px;color:${C.muted}">${sub}</p>` : ""
  }`;
}

function itemsTable(d: OrderEmailData) {
  const rows = d.items
    .map((it) => {
      const opt = optionText(it.options);
      return `<tr>
<td style="padding:10px 0;border-bottom:1px solid ${C.border}">${escapeHtml(it.name)}${opt ? `<br><span style="color:${C.muted};font-size:13px">${escapeHtml(opt)}</span>` : ""}</td>
<td style="padding:10px 8px;border-bottom:1px solid ${C.border};color:${C.muted};white-space:nowrap" align="center">×${it.qty}</td>
<td style="padding:10px 0;border-bottom:1px solid ${C.border};white-space:nowrap" align="right">${formatMnt(it.unitPriceMnt * it.qty)}</td>
</tr>`;
    })
    .join("");
  const line = (label: string, value: string, strong = false) =>
    `<tr><td colspan="2" style="padding:4px 0;${strong ? "font-weight:600" : `color:${C.muted}`}">${label}</td><td align="right" style="padding:4px 0;${strong ? "font-weight:600" : ""}">${value}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;font-size:14px">${rows}
${line("Барааны дүн", formatMnt(d.subtotalMnt))}
${line(`Хүргэлт (${escapeHtml(SHIPPING_LABELS[d.shippingMethod].title)})`, d.shippingMnt ? formatMnt(d.shippingMnt) : "Үнэгүй")}
${line("Нийт (НӨАТ орсон)", formatMnt(d.totalMnt), true)}
</table>`;
}

function itemsText(d: OrderEmailData) {
  return [
    ...d.items.map((it) => `- ${it.name}${optionText(it.options) ? ` (${optionText(it.options)})` : ""} ×${it.qty} — ${formatMnt(it.unitPriceMnt * it.qty)}`),
    `Барааны дүн: ${formatMnt(d.subtotalMnt)}`,
    `Хүргэлт: ${d.shippingMnt ? formatMnt(d.shippingMnt) : "Үнэгүй"}`,
    `Нийт (НӨАТ орсон): ${formatMnt(d.totalMnt)}`,
  ].join("\n");
}

function addressBlock(d: OrderEmailData) {
  return `<p style="margin:16px 0 0;font-size:14px"><span style="color:${C.muted}">Хүргэх хаяг</span><br>${escapeHtml(d.address.name)} · ${escapeHtml(d.address.phone)}<br>${escapeHtml(addressText(d.address))}</p>`;
}

function textEmail(lines: (string | false | null | undefined)[]) {
  return [...lines.filter((l): l is string => typeof l === "string"), "", `— ${STORE_NAME}`, supportLines().text].join("\n");
}

const greeting = (name: string) => (name.trim() ? `Сайн байна уу, ${name.trim()}.` : "Сайн байна уу.");

export function orderConfirmationEmail(d: OrderEmailData): RenderedEmail {
  const subject = `Захиалга баталгаажлаа — ${d.orderNo}`;
  const eta = SHIPPING_LABELS[d.shippingMethod].eta;
  const body = `${heading("Баярлалаа! Төлбөр амжилттай.", `${escapeHtml(greeting(d.customerName))} Таны <strong>${escapeHtml(d.orderNo)}</strong> захиалгын төлбөр баталгаажлаа. Бид бэлтгэж эхэлнэ.`)}
${itemsTable(d)}
${addressBlock(d)}
<p style="margin:8px 0 0;font-size:14px;color:${C.muted}">Хүргэлт: ${escapeHtml(SHIPPING_LABELS[d.shippingMethod].title)} — ${escapeHtml(eta)}. Хүргэлтэд гарахад дахин мэдэгдэнэ.</p>
${button(d.orderUrl, "Захиалгаа харах")}
<p style="margin:8px 0 0;font-size:13px;color:${C.muted}">eBarimt-ын баримт захиалгын хуудсанд гарна.</p>`;
  return {
    subject,
    html: layout({ title: subject, preheader: `${d.orderNo} — ${formatMnt(d.totalMnt)} төлөгдлөө.`, body, siteUrl: d.siteUrl }),
    text: textEmail([
      greeting(d.customerName),
      `${d.orderNo} захиалгын төлбөр баталгаажлаа.`,
      "",
      itemsText(d),
      "",
      `Хүргэх хаяг: ${d.address.name}, ${d.address.phone}, ${addressText(d.address)}`,
      `Хүргэлт: ${SHIPPING_LABELS[d.shippingMethod].title} — ${eta}`,
      "",
      `Захиалга: ${d.orderUrl}`,
    ]),
  };
}

export function orderShippedEmail(d: OrderEmailData): RenderedEmail {
  const subject = `Захиалга хүргэлтэд гарлаа — ${d.orderNo}`;
  const tracking = d.carrier || d.trackingNumber ? `${d.carrier ?? ""}${d.carrier && d.trackingNumber ? " · " : ""}${d.trackingNumber ?? ""}` : null;
  const body = `${heading("Таны захиалга замдаа гарлаа", `${escapeHtml(greeting(d.customerName))} <strong>${escapeHtml(d.orderNo)}</strong> захиалга хүргэлтэд гарлаа.`)}
${tracking ? `<p style="margin:16px 0;padding:12px 16px;background:${C.bg};border-radius:12px;font-size:14px"><span style="color:${C.muted}">Тээвэрлэгч · Tracking дугаар</span><br><strong>${escapeHtml(tracking)}</strong></p>` : ""}
${addressBlock(d)}
${button(d.orderUrl, "Захиалгаа харах")}`;
  return {
    subject,
    html: layout({ title: subject, preheader: tracking ? `Tracking: ${tracking}` : `${d.orderNo} хүргэлтэд гарлаа.`, body, siteUrl: d.siteUrl }),
    text: textEmail([
      greeting(d.customerName),
      `${d.orderNo} захиалга хүргэлтэд гарлаа.`,
      tracking && `Тээвэрлэгч · Tracking: ${tracking}`,
      `Хүргэх хаяг: ${addressText(d.address)}`,
      "",
      `Захиалга: ${d.orderUrl}`,
    ]),
  };
}

export function orderDeliveredEmail(d: OrderEmailData): RenderedEmail {
  const subject = `Захиалга хүргэгдлээ — ${d.orderNo}`;
  const body = `${heading("Хүргэгдлээ", `${escapeHtml(greeting(d.customerName))} <strong>${escapeHtml(d.orderNo)}</strong> захиалга хүргэгдсэн гэж тэмдэглэгдлээ. Таалагдана гэж найдаж байна.`)}
<p style="margin:16px 0 0;font-size:14px">Бараагаа хэрэглээд үнэлгээ үлдээвэл бусад хэрэглэгчдэд тус болно. Асуудал гарвал бидэнтэй холбогдоорой (нөхцөл: «Хүргэлт ба буцаалт» хуудас).</p>
${button(d.orderUrl, "Үнэлгээ үлдээх")}`;
  return {
    subject,
    html: layout({ title: subject, preheader: `${d.orderNo} хүргэгдлээ.`, body, siteUrl: d.siteUrl }),
    text: textEmail([
      greeting(d.customerName),
      `${d.orderNo} захиалга хүргэгдлээ.`,
      "Асуудал гарвал бидэнтэй холбогдоорой.",
      "",
      `Үнэлгээ үлдээх: ${d.orderUrl}`,
    ]),
  };
}

export function orderRefundedEmail(d: OrderEmailData, refund: { amountMnt: number }): RenderedEmail {
  const full = d.refundedMnt >= d.totalMnt;
  const subject = `Буцаалт бүртгэгдлээ — ${d.orderNo}`;
  const body = `${heading(full ? "Захиалгын төлбөрийг буцаалаа" : "Төлбөрийн хэсгийг буцаалаа", `${escapeHtml(greeting(d.customerName))} <strong>${escapeHtml(d.orderNo)}</strong> захиалгад буцаалт бүртгэгдлээ.`)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;font-size:14px">
<tr><td style="padding:4px 0;color:${C.muted}">Энэ удаа буцаасан</td><td align="right" style="padding:4px 0;font-weight:600">${formatMnt(refund.amountMnt)}</td></tr>
<tr><td style="padding:4px 0;color:${C.muted}">Нийт буцаасан</td><td align="right" style="padding:4px 0">${formatMnt(d.refundedMnt)} / ${formatMnt(d.totalMnt)}</td></tr>
</table>
<p style="margin:0;font-size:14px">Мөнгийг таны төлбөр хийсэн дансанд банкны шилжүүлгээр буцаасан. Банкнаас хамаарч 1–3 ажлын өдөрт орно. eBarimt-ын баримт мөн шинэчлэгдэнэ.</p>
${button(d.orderUrl, "Захиалгаа харах")}`;
  return {
    subject,
    html: layout({ title: subject, preheader: `${formatMnt(refund.amountMnt)} буцаагдлаа.`, body, siteUrl: d.siteUrl }),
    text: textEmail([
      greeting(d.customerName),
      `${d.orderNo} захиалгад ${formatMnt(refund.amountMnt)} буцаалт бүртгэгдлээ (нийт ${formatMnt(d.refundedMnt)} / ${formatMnt(d.totalMnt)}).`,
      "Мөнгө банкны шилжүүлгээр 1–3 ажлын өдөрт орно.",
      "",
      `Захиалга: ${d.orderUrl}`,
    ]),
  };
}

// ---------------------------------------------------------------------------
// Owner emails
// ---------------------------------------------------------------------------
export type LowStockRow = { name: string; sku: string; color: string | null; size: string | null; stock: number; threshold: number };

export function lowStockEmail(rows: LowStockRow[], adminUrl: string, siteUrl: string): RenderedEmail {
  const subject = rows.length === 1 ? `Нөөц багасав: ${rows[0].name} (${rows[0].stock} үлдсэн)` : `Нөөц багасав: ${rows.length} хувилбар`;
  const list = rows
    .map(
      (r) => `<tr><td style="padding:8px 0;border-bottom:1px solid ${C.border}">${escapeHtml(r.name)}<br><span style="color:${C.muted};font-size:13px">${escapeHtml(
        [r.sku, r.color, r.size].filter(Boolean).join(" · "),
      )}</span></td><td align="right" style="padding:8px 0;border-bottom:1px solid ${C.border};white-space:nowrap"><strong>${r.stock}</strong> <span style="color:${C.muted}">/ ${r.threshold}</span></td></tr>`,
    )
    .join("");
  const body = `${heading("Нөөц багасав", "Төлөгдсөн захиалгын дараа доорх хувилбарууд босго хэмжээндээ хүрлээ.")}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;font-size:14px">${list}</table>
${button(adminUrl, "Нөөц засах")}`;
  return {
    subject,
    html: layout({ title: subject, preheader: subject, body, siteUrl }),
    text: textEmail([
      "Нөөц багасав (үлдэгдэл / босго):",
      ...rows.map((r) => `- ${r.name} [${[r.sku, r.color, r.size].filter(Boolean).join(" · ")}]: ${r.stock} / ${r.threshold}`),
      "",
      adminUrl,
    ]),
  };
}

export function adminAlertEmail(message: string, adminUrl: string, siteUrl: string): RenderedEmail {
  const subject = `[${STORE_NAME}] Анхааруулга: ${message.length > 70 ? `${message.slice(0, 69)}…` : message}`;
  const body = `${heading("Анхаарах зүйл гарлаа")}
<p style="margin:16px 0;padding:12px 16px;background:${C.bg};border-left:3px solid ${C.caramel};font-size:14px">${escapeHtml(message)}</p>
<p style="margin:0;font-size:14px;color:${C.muted}">Дэлгэрэнгүйг админы хяналтын самбарын «Анхаарах» хэсгээс харна уу.</p>
${button(adminUrl, "Админ руу")}`;
  return { subject, html: layout({ title: subject, preheader: message, body, siteUrl }), text: textEmail([message, "", adminUrl]) };
}
