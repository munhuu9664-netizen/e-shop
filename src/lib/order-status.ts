export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: "Төлбөр хүлээж буй",
  paid: "Төлөгдсөн",
  processing: "Бэлтгэж буй",
  shipped: "Хүргэлтэд гарсан",
  delivered: "Хүргэгдсэн",
  cancelled: "Цуцлагдсан",
  refunded: "Буцаагдсан",
  partially_refunded: "Хэсэгчлэн буцаагдсан",
};

/** Customer holds paid goods → an eBarimt receipt is due (mirrors ebarimt-core RECEIPT_STATUSES). */
export const receiptEligible = (o: { status: string; totalMnt: number; refundedMnt: number }) =>
  ["paid", "processing", "shipped", "delivered", "partially_refunded"].includes(o.status) && o.totalMnt > o.refundedMnt;

export const isPaidLike =(s: string) => ["paid", "processing", "shipped", "delivered", "partially_refunded", "refunded"].includes(s);
