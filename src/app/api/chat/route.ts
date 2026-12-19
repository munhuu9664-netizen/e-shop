import { db } from "@/db";
import { getSessionUser } from "@/lib/auth/session";
import { CREDITS_HEADER, encodeEvent, type StreamEvent } from "@/lib/stylist";
import { consumeCredit, refundCredit } from "@/server/ai-usage-core";
import { getActiveCatalog } from "@/server/catalog";
import { openaiCall, stylistOrders } from "@/server/stylist";
import { StylistError, parseChatRequest, runStylist } from "@/server/stylist-core";
import { resolveVisitor } from "@/server/visitor";

/** Up to three model rounds; the stream ends at this limit on Vercel. */
export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024;

const json = (body: unknown, status: number, credits?: number) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...(credits === undefined ? {} : { [CREDITS_HEADER]: String(credits) }) },
  });

/**
 * AI stylist (prompt §12): validates the conversation, identifies the visitor from a
 * Fingerprint event, takes one of today's free messages atomically, then streams NDJSON
 * events. A message is given back when the model fails before saying anything.
 * Nothing about the chat is stored.
 */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "too_large" }, 413);
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "too_large" }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const parsed = parseChatRequest(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  const visitor = await resolveVisitor(parsed.eventId);
  if (!visitor.ok) return json({ error: visitor.error }, visitor.status);

  const left = await consumeCredit(db(), visitor.visitorId);
  if (left === null) return json({ error: "no_credits" }, 429, 0);

  let catalog, orders;
  try {
    const user = await getSessionUser();
    [catalog, orders] = await Promise.all([getActiveCatalog(), user ? stylistOrders(user.id) : Promise.resolve(null)]);
  } catch (err) {
    const back = await refundCredit(db(), visitor.visitorId);
    console.error("stylist context failed", err instanceof Error ? err.message : err);
    return json({ error: "unavailable" }, 503, back);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (e: StreamEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(encodeEvent(e)));
        } catch {
          open = false; // client went away
        }
      };
      try {
        await runStylist({ call: openaiCall(), messages: parsed.messages, catalog, orders, emit, signal: req.signal });
      } catch (err) {
        const answered = err instanceof StylistError && err.answered;
        console.error("stylist failed", err instanceof Error ? err.message : err);
        if (!answered) emit({ type: "credits", left: await refundCredit(db(), visitor.visitorId) });
        emit({
          type: "error",
          message: answered ? "Хариулт тасарлаа. Дахин асууна уу." : "Стилист одоогоор хариулах боломжгүй байна. Эрх тань хасагдаагүй — дахин оролдоно уу.",
        });
      }
      emit({ type: "done" });
      if (open) controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      [CREDITS_HEADER]: String(left),
    },
  });
}
