/**
 * Phase 8: request validation, the NDJSON format, Fingerprint event checks and the stylist
 * loop driven by a scripted fake model (no OpenAI calls).
 */
import type { Event } from "@fingerprint/node-sdk";
import type { ResponseCreateParamsStreaming, ResponseStreamEvent } from "openai/resources/responses/responses";
import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "@/lib/catalog-types";
import { STYLIST_MAX_CHARS, STYLIST_MAX_MESSAGES, decodeEvents, encodeEvent, type ChatOrder, type StreamEvent } from "@/lib/stylist";
import { STYLIST_MAX_ROUNDS, StylistError, buildInstructions, parseChatRequest, runStylist, type ModelCall } from "@/server/stylist-core";
import { EVENT_MAX_AGE_MS, checkEvent } from "@/server/visitor-core";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
function product(slug: string, over: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: slug.length,
    slug,
    name: `Бараа ${slug}`,
    description: "Тайлбар",
    highlights: [],
    brand: "Maison",
    tags: [],
    specs: [],
    colors: [],
    categoryId: 1,
    categorySlug: "living",
    categoryName: "Тавилга",
    deliveryZone: "all",
    position: 0,
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: new Date(0).toISOString(),
    seoTitle: null,
    seoDescription: null,
    images: [{ type: "image", url: `/placeholders/photos/${slug}.jpg`, alt: "" }],
    video: null,
    variants: [{ id: 10 + slug.length, sku: `SKU-${slug}`, color: null, size: null, priceMnt: 50_000, compareAtMnt: null, stock: 3, lowStockThreshold: 2 }],
    minPriceMnt: 50_000,
    maxPriceMnt: 50_000,
    compareAtMnt: null,
    inStock: true,
    sizes: [],
    ...over,
  };
}
const CATALOG = [product("lamp"), product("vase"), product("chair"), product("throw")];
const ORDER: ChatOrder = {
  id: 1042,
  number: "ORD-1042",
  status: "shipped",
  statusLabel: "Хүргэлтэд гарсан",
  createdAt: new Date("2026-12-01T10:00:00Z").toISOString(),
  totalMnt: 95_000,
  itemCount: 2,
  firstItemName: "Бараа vase",
  firstItemImage: null,
  carrier: "Өөрийн жолооч",
  trackingNumber: "99112233",
};

type Round = { text?: string[]; calls?: { name: string; args: unknown }[]; fail?: "throw" | "failed"; failAfterText?: boolean };

/** A fake streaming model: one scripted round per call; records the params it received. */
function fakeModel(rounds: Round[]) {
  const seen: ResponseCreateParamsStreaming[] = [];
  const call: ModelCall = async (params) => {
    seen.push(structuredClone(params));
    const r = rounds[seen.length - 1] ?? { text: ["…"] };
    if (r.fail === "throw" && !r.failAfterText) throw new Error("boom");
    async function* gen(): AsyncGenerator<ResponseStreamEvent> {
      let seq = 0;
      for (const delta of r.text ?? []) yield { type: "response.output_text.delta", delta, item_id: "m", output_index: 0, content_index: 0, sequence_number: seq++, logprobs: [] } as ResponseStreamEvent;
      if (r.failAfterText) throw new Error("connection reset");
      if (r.fail === "failed") {
        yield { type: "response.failed", sequence_number: seq++, response: { error: { message: "server_error" } } } as unknown as ResponseStreamEvent;
        return;
      }
      const output = (r.calls ?? []).map((c, i) => ({ type: "function_call", call_id: `call_${seen.length}_${i}`, name: c.name, arguments: JSON.stringify(c.args), status: "completed" }));
      yield { type: "response.completed", sequence_number: seq++, response: { output } } as unknown as ResponseStreamEvent;
    }
    return gen();
  };
  return { call, seen };
}

async function run(rounds: Round[], orders: ChatOrder[] | null = [ORDER]) {
  const events: StreamEvent[] = [];
  const model = fakeModel(rounds);
  const outcome = await runStylist({ call: model.call, messages: [{ role: "user", content: "Сайн уу" }], catalog: CATALOG, orders, emit: (e) => events.push(e) });
  return { events, outcome, seen: model.seen };
}

// ---------------------------------------------------------------------------
describe("parseChatRequest", () => {
  const ok = { role: "user", content: "Гэрэл хайж байна" };
  it("accepts a valid conversation and a well-formed event id", () => {
    const r = parseChatRequest({ messages: [ok], eventId: "1708102555327.NLOjmg" });
    expect(r).toEqual({ ok: true, messages: [ok], eventId: "1708102555327.NLOjmg" });
  });
  it(`refuses more than ${STYLIST_MAX_MESSAGES} messages and messages over ${STYLIST_MAX_CHARS} characters`, () => {
    expect(parseChatRequest({ messages: Array(STYLIST_MAX_MESSAGES + 1).fill(ok) })).toEqual({ ok: false, error: "too_many_messages" });
    expect(parseChatRequest({ messages: [{ role: "user", content: "а".repeat(STYLIST_MAX_CHARS + 1) }] })).toEqual({ ok: false, error: "message_too_long" });
    expect(parseChatRequest({ messages: Array(STYLIST_MAX_MESSAGES).fill(ok) }).ok).toBe(true);
  });
  it("refuses other roles, empty text, a conversation ending with the assistant, and junk", () => {
    expect(parseChatRequest({ messages: [{ role: "system", content: "x" }] }).ok).toBe(false);
    expect(parseChatRequest({ messages: [{ role: "user", content: "   " }] }).ok).toBe(false);
    expect(parseChatRequest({ messages: [ok, { role: "assistant", content: "x" }] }).ok).toBe(false);
    expect(parseChatRequest({ messages: [] }).ok).toBe(false);
    expect(parseChatRequest("hello").ok).toBe(false);
    expect(parseChatRequest(null).ok).toBe(false);
  });
  it("drops a malformed event id instead of passing it on", () => {
    const r = parseChatRequest({ messages: [ok], eventId: "../../etc" });
    expect(r.ok && r.eventId).toBe(null);
  });
});

describe("NDJSON", () => {
  it("round-trips events split across chunks", () => {
    const wire = encodeEvent({ type: "text", delta: "Сайн " }) + encodeEvent({ type: "products", slugs: ["lamp"], products: [] }) + encodeEvent({ type: "done" });
    const a = decodeEvents(wire.slice(0, 20));
    const b = decodeEvents(a.rest + wire.slice(20));
    expect([...a.events, ...b.events].map((e) => e.type)).toEqual(["text", "products", "done"]);
    expect(b.rest).toBe("");
  });
});

describe("checkEvent (Fingerprint)", () => {
  const now = 1_800_000_000_000;
  const base = { source: "device", event_id: "e1", timestamp: now - 5_000, bot: "not_detected", replayed: false, identification: { visitor_id: "VIS123" } } as unknown as Event;
  const withOver = (over: Record<string, unknown>) => ({ ...base, ...over }) as unknown as Event;
  it("takes the visitor id from the server-side event", () => {
    expect(checkEvent(base, now)).toEqual({ ok: true, visitorId: "fp:VIS123" });
  });
  it("refuses bots (bad and good), replayed and stale events, and ruleset blocks", () => {
    expect(checkEvent(withOver({ bot: "bad" }), now)).toMatchObject({ ok: false, reason: "bot" });
    expect(checkEvent(withOver({ bot: "good" }), now)).toMatchObject({ ok: false, reason: "bot" });
    expect(checkEvent(withOver({ replayed: true }), now)).toMatchObject({ ok: false, reason: "replayed" });
    expect(checkEvent(withOver({ timestamp: now - EVENT_MAX_AGE_MS - 1 }), now)).toMatchObject({ ok: false, reason: "stale" });
    expect(checkEvent(withOver({ rule_action: { type: "block" } }), now)).toMatchObject({ ok: false, reason: "blocked" });
    expect(checkEvent(base, now, { requireRuleAllow: true })).toMatchObject({ ok: false, reason: "blocked" });
    expect(checkEvent(withOver({ identification: undefined }), now)).toMatchObject({ ok: false, reason: "no_visitor" });
    expect(checkEvent(withOver({ source: "edge" }), now)).toMatchObject({ ok: false, reason: "not_device" });
  });
});

describe("buildInstructions", () => {
  it("lists the catalog and the orders, and tells guests to sign in", () => {
    const signedIn = buildInstructions(CATALOG, [ORDER]);
    expect(signedIn).toContain("slug=lamp");
    expect(signedIn).toContain("ORD-1042");
    expect(signedIn).toContain("Mongolian");
    expect(buildInstructions(CATALOG, null)).toContain("not signed in");
  });
});

describe("runStylist", () => {
  it("streams text and turns show_products into product cards (≤3, catalog only)", async () => {
    const { events, outcome, seen } = await run([
      { calls: [{ name: "show_products", args: { slugs: ["lamp", "ghost", "vase", "chair", "throw"] } }] },
      { text: ["Эдгээр ", "тохирно."] },
    ]);
    const cards = events.filter((e) => e.type === "products");
    expect(cards).toHaveLength(1);
    expect(cards[0].type === "products" && cards[0].slugs).toEqual(["lamp", "vase", "chair"]);
    expect(cards[0].type === "products" && cards[0].products[0].only?.variantId).toBe(CATALOG[0].variants[0].id);
    expect(events.filter((e) => e.type === "text").map((e) => (e.type === "text" ? e.delta : "")).join("")).toBe("Эдгээр тохирно.");
    expect(outcome.rounds).toBe(2);

    // Second round replays the tool call and its output; nothing is stored at OpenAI.
    const second = seen[1];
    expect(second.store).toBe(false);
    const items = second.input as { type?: string }[];
    expect(items.some((i) => i.type === "function_call")).toBe(true);
    expect(items.some((i) => i.type === "function_call_output")).toBe(true);
    expect(second.reasoning?.effort).toBe("low");
    expect(second.max_output_tokens).toBe(2000);
  });

  it("offers show_order only with an enum of the customer's own order numbers", async () => {
    const { events, seen } = await run([{ calls: [{ name: "show_order", args: { number: "ORD-1042" } }] }, { text: ["Таны захиалга замдаа явж байна."] }]);
    expect(events.find((e) => e.type === "order")).toMatchObject({ type: "order", order: { number: "ORD-1042" } });
    const tool = (seen[0].tools ?? []).find((t) => t.type === "function" && t.name === "show_order");
    expect(tool && tool.type === "function" && tool.strict).toBe(true);
    expect(JSON.stringify(tool)).toContain('"enum":["ORD-1042"]');

    const guest = await run([{ text: ["Нэвтэрнэ үү."] }], null);
    expect((guest.seen[0].tools ?? []).map((t) => (t.type === "function" ? t.name : t.type))).toEqual(["show_products"]);
  });

  it(`stops after ${STYLIST_MAX_ROUNDS} rounds; the last round may not call tools`, async () => {
    const always = { calls: [{ name: "show_products", args: { slugs: ["lamp"] } }] };
    const { seen, outcome } = await run([always, always, { text: ["Дууслаа."] }, always]);
    expect(outcome.rounds).toBe(STYLIST_MAX_ROUNDS);
    expect(seen).toHaveLength(STYLIST_MAX_ROUNDS);
    expect(seen.map((s) => s.tool_choice)).toEqual(["auto", "auto", "none"]);
  });

  it("reports whether the customer saw anything before a failure (for the refund)", async () => {
    await expect(run([{ fail: "throw" }])).rejects.toMatchObject({ answered: false });
    await expect(run([{ fail: "failed" }])).rejects.toBeInstanceOf(StylistError);
    await expect(run([{ text: ["Хагас "], fail: "throw", failAfterText: true }])).rejects.toMatchObject({ answered: true });
  });
});
