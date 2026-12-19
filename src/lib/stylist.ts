// AI stylist: limits and the NDJSON wire format shared by /api/chat and the chat panel (prompt §12).

/** Free messages per visitor per day (Ulaanbaatar calendar day). */
export const STYLIST_DAILY_LIMIT = 3;
/** Request limits: whole conversation, and each message. */
export const STYLIST_MAX_MESSAGES = 20;
export const STYLIST_MAX_CHARS = 2000;
/** Products per show_products call. */
export const STYLIST_MAX_PRODUCTS = 3;
/** Header carrying the visitor's remaining free messages for today. */
export const CREDITS_HEADER = "x-credits-left";

export type ChatRole = "user" | "assistant";
export type ChatMessage = { role: ChatRole; content: string };

/** Enough of a product to render a card and, for single-option products, add it to the bag. */
export type ChatProduct = {
  id: number;
  slug: string;
  name: string;
  categoryName: string;
  categorySlug: string;
  image: string | null;
  minPriceMnt: number;
  compareAtMnt: number | null;
  inStock: boolean;
  deliveryZone: "all" | "ulaanbaatar_only";
  /** Set when the product has exactly one variant and it is in stock: the card can add it directly. */
  only: { variantId: number; sku: string; color: string | null; size: string | null; priceMnt: number; compareAtMnt: number | null; stock: number } | null;
};

export type ChatOrder = {
  id: number;
  number: string;
  status: string;
  statusLabel: string;
  createdAt: string; // ISO
  totalMnt: number;
  itemCount: number;
  firstItemName: string | null;
  firstItemImage: string | null;
  carrier: string | null;
  trackingNumber: string | null;
};

export type StreamEvent =
  | { type: "text"; delta: string }
  | { type: "products"; slugs: string[]; products: ChatProduct[] }
  | { type: "order"; order: ChatOrder }
  /** Sent after a refund (OpenAI failed before answering) so the counter is correct again. */
  | { type: "credits"; left: number }
  | { type: "error"; message: string }
  | { type: "done" };

export const encodeEvent = (e: StreamEvent) => `${JSON.stringify(e)}\n`;

/** Splits an NDJSON chunk stream into events; keeps the unfinished tail in `buffer`. */
export function decodeEvents(buffer: string): { events: StreamEvent[]; rest: string } {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const events: StreamEvent[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line) as StreamEvent);
    } catch {
      // A malformed line is skipped rather than killing the conversation.
    }
  }
  return { events, rest };
}

/** Starter questions shown as chips in an empty conversation. */
export const STYLIST_SUGGESTIONS = [
  "Зочны өрөөндөө дулаан өнгийн гэрэл хайж байна",
  "150,000₮-өөс доош бэлэг санал болгоно уу",
  "Ноосон цамцны размер яаж сонгох вэ?",
  "Миний захиалга хаана явна?",
] as const;
