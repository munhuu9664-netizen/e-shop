"use client";

import { FingerprintContext } from "@fingerprint/react";
import { ArrowUpIcon, SparklesIcon, XIcon } from "lucide-react";
import { useContext, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  CREDITS_HEADER,
  STYLIST_DAILY_LIMIT,
  STYLIST_MAX_CHARS,
  STYLIST_MAX_MESSAGES,
  STYLIST_SUGGESTIONS,
  decodeEvents,
  type ChatMessage,
  type ChatOrder,
  type ChatProduct,
  type StreamEvent,
} from "@/lib/stylist";
import { cn } from "@/lib/utils";
import { ChatOrderCard, ChatProductCard } from "./stylist-cards";

type Block = { kind: "products"; products: ChatProduct[] } | { kind: "order"; order: ChatOrder };
type UiMessage = { id: number; role: "user" | "assistant"; text: string; blocks: Block[]; error?: string; pending?: boolean };

const ERRORS: Record<string, string> = {
  no_credits: "Өнөөдрийн үнэгүй мессеж дууслаа. Маргааш дахин ирээрэй.",
  identification_required: "Таныг таньж чадсангүй. Хуудсаа шинэчлээд дахин оролдоно уу.",
  identification_unavailable: "Стилист түр ажиллахгүй байна. Хэсэг хугацааны дараа оролдоно уу.",
  unavailable: "Стилист түр ажиллахгүй байна. Хэсэг хугацааны дараа оролдоно уу.",
  message_too_long: `Мессеж ${STYLIST_MAX_CHARS} тэмдэгтээс урт байна.`,
  too_many_messages: "Яриа хэт урт боллоо. Шинээр эхлүүлнэ үү.",
};
const errorText = (code: string, status: number) =>
  ERRORS[code] ?? (status === 403 ? "Таны хүсэлтийг шалгаж чадсангүй. Хөтчийн өргөтгөлөө түр унтрааж үзнэ үү." : "Алдаа гарлаа. Дахин оролдоно уу.");

/** Plain-text history for the API (cards are summarised so the model remembers them). */
function history(messages: UiMessage[]): ChatMessage[] {
  return messages
    .filter((m) => !m.error)
    .map((m): ChatMessage | null => {
      const cards = m.blocks.map((b) => (b.kind === "products" ? `[карт: ${b.products.map((p) => p.name).join(", ")}]` : `[захиалга: ${b.order.number}]`));
      const content = [m.text.trim(), ...cards].filter(Boolean).join("\n").slice(0, STYLIST_MAX_CHARS);
      return content ? { role: m.role, content } : null;
    })
    .filter((m): m is ChatMessage => m !== null);
}

export function StylistPanel({ open, onClose, draft }: { open: boolean; onClose: () => void; draft: { text: string; n: number } | null }) {
  const fp = useContext(FingerprintContext);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [credits, setCredits] = useState<number | null>(null);
  const nextId = useRef(1);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // A new draft (e.g. «Стилистээс асуух» on a product) replaces the input once.
  const [draftSeen, setDraftSeen] = useState(0);
  if (draft && draft.n !== draftSeen) {
    setDraftSeen(draft.n);
    setInput(draft.text);
  }

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const outOfCredits = credits === 0;
  const tooLong = messages.length + 2 > STYLIST_MAX_MESSAGES;

  function patch(id: number, fn: (m: UiMessage) => UiMessage) {
    setMessages((list) => list.map((m) => (m.id === id ? fn(m) : m)));
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy || outOfCredits || tooLong) return;
    if (content.length > STYLIST_MAX_CHARS) return;
    const user: UiMessage = { id: nextId.current++, role: "user", text: content, blocks: [] };
    const reply: UiMessage = { id: nextId.current++, role: "assistant", text: "", blocks: [], pending: true };
    const body = { messages: [...history(messages), { role: "user" as const, content }].slice(-STYLIST_MAX_MESSAGES), eventId: null as string | null };
    setMessages((list) => [...list, user, reply]);
    setInput("");
    setBusy(true);

    const fail = (message: string) => patch(reply.id, (m) => ({ ...m, pending: false, error: message }));
    try {
      if (process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY) {
        try {
          body.eventId = (await fp.getVisitorData()).event_id;
        } catch {
          fail("Таныг таньж чадсангүй. Зар хаагч өргөтгөлөө түр унтрааж үзнэ үү.");
          return;
        }
      }
      const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const left = res.headers.get(CREDITS_HEADER);
      if (left !== null) setCredits(Number(left));
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        fail(errorText(err.error ?? "", res.status));
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const { events, rest } = decodeEvents(buffer + value);
        buffer = rest;
        for (const e of events) apply(reply.id, e);
      }
      patch(reply.id, (m) => (m.text || m.blocks.length || m.error ? { ...m, pending: false } : { ...m, pending: false, error: "Хариулт ирсэнгүй. Дахин асууна уу." }));
    } catch {
      fail("Сүлжээний алдаа. Дахин оролдоно уу.");
    } finally {
      setBusy(false);
    }
  }

  function apply(id: number, e: StreamEvent) {
    switch (e.type) {
      case "text":
        return patch(id, (m) => ({ ...m, pending: false, text: m.text + e.delta }));
      case "products":
        return patch(id, (m) => ({ ...m, pending: false, blocks: [...m.blocks, { kind: "products", products: e.products }] }));
      case "order":
        return patch(id, (m) => ({ ...m, pending: false, blocks: [...m.blocks, { kind: "order", order: e.order }] }));
      case "credits":
        return setCredits(e.left);
      case "error":
        return patch(id, (m) => ({ ...m, pending: false, error: e.message }));
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input);
    }
  }

  const closeOnNavigate = () => {
    if (window.matchMedia("(max-width: 639px)").matches) onClose();
  };

  return (
    <section
      role="dialog"
      aria-label="AI стилист"
      aria-hidden={!open}
      inert={!open}
      data-testid="stylist-panel"
      className={cn(
        "fixed z-50 flex flex-col overflow-hidden bg-background shadow-2xl transition-[opacity,transform,visibility] duration-200 motion-reduce:transition-none",
        "inset-0 sm:inset-auto sm:right-6 sm:bottom-6 sm:h-[min(40rem,calc(100svh-6rem))] sm:w-[26rem] sm:rounded-3xl sm:border",
        open ? "visible translate-y-0 opacity-100" : "pointer-events-none invisible translate-y-4 opacity-0",
      )}
    >
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <span className="flex size-9 items-center justify-center rounded-full bg-caramel/15 text-caramel">
          <SparklesIcon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-tight">AI стилист</h2>
          <p className="text-xs text-muted-foreground" data-testid="stylist-credits">
            {credits === null ? `Өдөрт ${STYLIST_DAILY_LIMIT} үнэгүй мессеж` : outOfCredits ? "Өнөөдрийн эрх дууссан" : `Өнөөдөр ${credits} үнэгүй мессеж үлдлээ`}
          </p>
        </div>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label="Хаах" onClick={onClose}>
          <XIcon />
        </Button>
      </header>

      <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4" aria-live="polite" aria-busy={busy}>
        {messages.length === 0 && (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-muted-foreground">
              Сайн байна уу! Өрөөгөө тайлбарлаад зөвлөгөө аваарай — би манай бараанаас санал болгоно. Нэвтэрсэн бол захиалгынхаа төлөвийг ч асууж болно.
            </p>
            <ul className="flex flex-wrap gap-2" aria-label="Жишээ асуултууд">
              {STYLIST_SUGGESTIONS.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => void send(s)}
                    disabled={busy || outOfCredits}
                    className="rounded-full border bg-card px-3 py-1.5 text-left text-xs transition-colors hover:bg-muted disabled:opacity-50"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {messages.map((m) =>
          m.role === "user" ? (
            <p key={m.id} className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
              {m.text}
            </p>
          ) : (
            <div key={m.id} className="max-w-[92%] space-y-2" data-testid="stylist-reply">
              {m.pending && (
                <span className="inline-flex gap-1 rounded-2xl rounded-bl-md bg-secondary px-3.5 py-3" role="status" aria-label="Стилист бичиж байна">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="size-1.5 animate-bounce rounded-full bg-muted-foreground motion-reduce:animate-none" style={{ animationDelay: `${i * 150}ms` }} />
                  ))}
                </span>
              )}
              {m.text && <p className="rounded-2xl rounded-bl-md bg-secondary px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap">{m.text}</p>}
              {m.blocks.map((b, i) =>
                b.kind === "products" ? (
                  <ul key={i} className="space-y-2">
                    {b.products.map((p) => (
                      <ChatProductCard key={p.slug} product={p} onNavigate={closeOnNavigate} />
                    ))}
                  </ul>
                ) : (
                  <ChatOrderCard key={i} order={b.order} onNavigate={closeOnNavigate} />
                ),
              )}
              {m.error && (
                <p className="rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-2 text-sm text-destructive" data-testid="stylist-error">
                  {m.error}
                </p>
              )}
            </div>
          ),
        )}
      </div>

      <form onSubmit={onSubmit} className="border-t px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {outOfCredits ? (
          <p className="px-1 pb-1 text-sm text-muted-foreground">{ERRORS.no_credits}</p>
        ) : tooLong ? (
          <p className="px-1 pb-1 text-sm text-muted-foreground">
            Яриа хэт урт боллоо.{" "}
            <button type="button" className="underline underline-offset-4" onClick={() => setMessages([])}>
              Шинээр эхлэх
            </button>
          </p>
        ) : (
          <div className="flex items-end gap-2 rounded-2xl border bg-card p-1.5 focus-within:ring-2 focus-within:ring-ring/50">
            <label htmlFor="stylist-input" className="sr-only">
              Стилистэд асуулт
            </label>
            <textarea
              id="stylist-input"
              ref={inputRef}
              rows={1}
              value={input}
              maxLength={STYLIST_MAX_CHARS}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Асуултаа бичнэ үү…"
              className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none [field-sizing:content] placeholder:text-muted-foreground"
            />
            <Button type="submit" size="icon" className="shrink-0 rounded-full" aria-label="Илгээх" disabled={busy || !input.trim()}>
              <ArrowUpIcon />
            </Button>
          </div>
        )}
        <p className="mt-2 px-1 text-[11px] text-muted-foreground">
          {input.length > STYLIST_MAX_CHARS - 200 && (
            <span className="tabular-nums">
              {input.length}/{STYLIST_MAX_CHARS} ·{" "}
            </span>
          )}
          AI алдаа гаргаж болно. Яриа хадгалагдахгүй.
        </p>
      </form>
    </section>
  );
}
