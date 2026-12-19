"use client";

import { LoaderCircleIcon, ReceiptTextIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { formatMnt } from "@/lib/money";
import type { ReceiptView } from "@/lib/receipt-types";
import { showReceiptAction } from "@/server/receipt-actions";

type Issued = { ddtd: string; business: boolean; amountMnt: number };

/**
 * eBarimt box. If the receipt is not issued yet, asks the server once on mount: the response
 * that issues it carries the lottery number and QR, shown here and nowhere else (docs forbid
 * storing them). Later visits only show the ДДТД.
 */
export function ReceiptPanel({ orderId, issued, eligible }: { orderId: number; issued: Issued | null; eligible: boolean }) {
  const [view, setView] = useState<ReceiptView | null>(null);
  const [pending, start] = useTransition();
  const asked = useRef(false);

  const ask = () =>
    start(async () => {
      setView(await showReceiptAction(orderId));
    });

  useEffect(() => {
    if (issued || !eligible || asked.current) return;
    asked.current = true; // once, even under StrictMode's double effect
    ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if ((!eligible && !issued) || view?.state === "not_needed") return null;

  const shown = view?.state === "issued" ? view : null;
  const ddtd = shown?.ddtd ?? issued?.ddtd ?? null;
  const business = shown?.business ?? issued?.business ?? false;

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-6 text-sm" data-testid="ebarimt-panel">
      <h2 className="flex items-center gap-2 text-lg">
        <ReceiptTextIcon className="size-5 text-caramel" strokeWidth={1.5} /> eBarimt
      </h2>

      {shown && (shown.lottery || shown.qrSrc) ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {shown.qrSrc && (
            // eslint-disable-next-line @next/next/no-img-element -- generated data URI, nothing to optimise
            <img src={shown.qrSrc} alt="eBarimt QR код" className="size-40 rounded-lg border bg-white p-1" data-testid="ebarimt-qr" />
          )}
          <div className="space-y-1">
            {shown.lottery && (
              <p>
                Сугалааны дугаар: <span className="font-mono text-base" data-testid="ebarimt-lottery">{shown.lottery}</span>
              </p>
            )}
            <p className="text-muted-foreground">
              Дүн {formatMnt(shown.amount)} · НӨАТ {shown.vat.toLocaleString("mn-MN", { maximumFractionDigits: 2 })}₮
            </p>
            <p className="rounded-lg bg-caramel/10 px-3 py-2 text-xs text-foreground">
              Сугалааны дугаар, QR код зөвхөн одоо нэг удаа харагдана — eBarimt аппаараа уншуулах эсвэл зураг авч хадгална уу.
            </p>
          </div>
        </div>
      ) : null}

      {ddtd ? (
        <p className="text-muted-foreground">
          {business ? "Байгууллагын" : "Иргэний"} баримт олгогдсон · ДДТД <span className="font-mono break-all text-foreground" data-testid="ebarimt-ddtd">{ddtd}</span>
          {!shown?.lottery && !shown?.qrSrc && !business && (
            <span className="mt-1 block text-xs">Сугалааны дугаар, QR зөвхөн баримт олгох үед нэг удаа харагддаг тул дахин харуулах боломжгүй.</span>
          )}
        </p>
      ) : pending || view === null ? (
        <p className="flex items-center gap-2 text-muted-foreground">
          <LoaderCircleIcon className="size-4 animate-spin" /> Баримт олгож байна…
        </p>
      ) : view.state === "failed" ? (
        <p className="text-muted-foreground">Баримт олгоход алдаа гарлаа. Бид шалгаж байна — шаардлагатай бол холбогдоно.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
          <span>Баримт бэлтгэгдэж байна. Хэдэн минутын дараа дахин шалгана уу.</span>
          <Button size="sm" variant="outline" className="rounded-full" onClick={ask} disabled={pending}>
            <RefreshCwIcon /> Дахин шалгах
          </Button>
        </div>
      )}
    </section>
  );
}
