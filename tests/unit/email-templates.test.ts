import { describe, expect, it } from "vitest";
import {
  adminAlertEmail,
  escapeHtml,
  lowStockEmail,
  orderConfirmationEmail,
  orderRefundedEmail,
  orderShippedEmail,
  type OrderEmailData,
} from "@/lib/email/templates";
import { isDeliverable } from "@/server/email-core";

const order = (over: Partial<OrderEmailData> = {}): OrderEmailData => ({
  orderNo: "ORD-1042",
  customerName: "Болд",
  items: [
    { name: "Merino цамц", options: { color: "Oat", size: "M" }, qty: 2, unitPriceMnt: 120_000 },
    { name: "Аяга", options: {}, qty: 1, unitPriceMnt: 30_000 },
  ],
  subtotalMnt: 270_000,
  shippingMnt: 5_000,
  totalMnt: 275_000,
  refundedMnt: 0,
  address: { name: "Болд", phone: "99112233", province: "Улаанбаатар", district: "Хан-Уул", khoroo: "11-р хороо", detail: "Тест байр 1" },
  shippingMethod: "standard",
  carrier: null,
  trackingNumber: null,
  orderUrl: "https://shop.mn/account/orders/1042",
  siteUrl: "https://shop.mn",
  ...over,
});

describe("email templates", () => {
  it("confirmation: subject, lines, totals, link, text part", () => {
    const e = orderConfirmationEmail(order());
    expect(e.subject).toBe("Захиалга баталгаажлаа — ORD-1042");
    expect(e.html).toContain("Merino цамц");
    expect(e.html).toContain("Oat · M");
    expect(e.html).toContain("240,000₮"); // 2 × 120,000
    expect(e.html).toContain("275,000₮");
    expect(e.html).toContain('href="https://shop.mn/account/orders/1042"');
    expect(e.html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(e.text).toContain("Нийт (НӨАТ орсон): 275,000₮");
    expect(e.text).not.toContain("<");
  });

  it("escapes everything that comes from customers or admins", () => {
    const e = orderShippedEmail(order({ customerName: '<img src=x onerror="alert(1)">', carrier: "<b>Jolooch</b>", trackingNumber: "T&1" }));
    expect(e.html).not.toContain("<img src=x");
    expect(e.html).not.toContain("<b>Jolooch");
    expect(e.html).toContain("&lt;b&gt;Jolooch&lt;/b&gt; · T&amp;1");
    expect(escapeHtml(`"'<>&`)).toBe("&quot;&#39;&lt;&gt;&amp;");
  });

  it("shipped shows tracking; refund shows this and total refunded", () => {
    expect(orderShippedEmail(order({ carrier: "Өөрийн жолооч", trackingNumber: "T-1" })).text).toContain("Өөрийн жолооч · T-1");
    const r = orderRefundedEmail(order({ refundedMnt: 100_000 }), { amountMnt: 60_000 });
    expect(r.html).toContain("60,000₮");
    expect(r.html).toContain("100,000₮ / 275,000₮");
    expect(r.html).toContain("Төлбөрийн хэсгийг буцаалаа");
    expect(orderRefundedEmail(order({ refundedMnt: 275_000 }), { amountMnt: 275_000 }).html).toContain("Захиалгын төлбөрийг буцаалаа");
  });

  it("owner emails", () => {
    const low = lowStockEmail([{ name: "Ваар", sku: "V-1", color: null, size: null, stock: 2, threshold: 5 }], "https://shop.mn/admin/inventory?low=1", "https://shop.mn");
    expect(low.subject).toBe("Нөөц багасав: Ваар (2 үлдсэн)");
    expect(low.html).toContain("admin/inventory?low=1");
    const alert = adminAlertEmail("x".repeat(200), "https://shop.mn/admin", "https://shop.mn");
    expect(alert.subject.length).toBeLessThan(100);
  });
});

describe("recipients", () => {
  it("never mails seed or test addresses", () => {
    for (const e of ["a@example.com", "b@EXAMPLE.org", "c@sub.example.net", "d@shop.test", "e@x.invalid", "f@localhost", "g@example"]) {
      expect(isDeliverable(e), e).toBe(false);
    }
    for (const e of ["bold@gmail.com", "orders@maison.mn", "x@notexample.com", "y@example.com.mn"]) {
      expect(isDeliverable(e), e).toBe(true);
    }
    expect(isDeliverable("no-at-sign")).toBe(false);
  });
});
