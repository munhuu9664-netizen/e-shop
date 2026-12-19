"use client";

import { LoaderCircleIcon, RefreshCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatMnt } from "@/lib/money";
import { cancelOrderAction, mockPayAction } from "@/server/checkout-actions";

type View = { orderStatus: string; paymentStatus: string | null; holdExpiresAt: string | null };
type Props = {
  orderId: number;
  orderNo: string;
  amountMnt: number;
  payee: string;
  qrImage: string | null;
  urls: { name: string; logo: string; link: string }[];
  holdExpiresAt: string | null;
  mock: boolean;
};

const POLL_MS = 3_000;

function useCountdown(until: string | null) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // First tick right away (async, so the server render and hydration agree on "—").
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (!until || now === null) return null;
  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  return { left, text: `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}` };
}

export function PayView(p: Props) {
  const router = useRouter();
  const [view, setView] = useState<View>({ orderStatus: "pending", paymentStatus: "open", holdExpiresAt: p.holdExpiresAt });
  const [checking, setChecking] = useState(false);
  const [pendingAction, startAction] = useTransition();
  const done = useRef(false);
  const countdown = useCountdown(view.holdExpiresAt);

  const check = useCallback(
    async (force = false) => {
      if (done.current) return;
      try {
        const res = await fetch(`/api/payments/${p.orderId}/status${force ? "?check=1" : ""}`, { cache: "no-store" });
        if (res.status === 429) {
          if (force) toast.info("Түр хүлээгээд дахин шалгана уу.");
          return;
        }
        if (!res.ok) return;
        const v = (await res.json()) as View;
        setView(v);
        if (v.orderStatus === "paid") {
          done.current = true;
          router.replace(`/checkout/success?order=${p.orderId}`);
        } else if (v.orderStatus === "cancelled") {
          done.current = true;
          router.replace(`/checkout/cancel?order=${p.orderId}`);
        } else if (force) {
          toast.info("Төлбөр хараахан орж ирээгүй байна.");
        }
      } catch {
        /* offline: next tick retries */
      }
    },
    [p.orderId, router],
  );

  // Poll every 3 s while the tab is visible (Verify docs: ask every 3 s while paying).
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (!timer && document.visibilityState === "visible") timer = setInterval(() => void check(), POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        void check();
        start();
      } else stop();
    };
    start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [check]);

  const expired = countdown?.left === 0;

  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,22rem)_1fr] md:items-start">
      <div className="space-y-4">
        <div className="relative mx-auto aspect-square w-full max-w-80 overflow-hidden rounded-2xl border bg-white p-4">
          {p.mock ? (
            <div className="grid size-full place-items-center rounded-xl border-2 border-dashed text-center text-sm text-muted-foreground" data-testid="mock-qr">
              <span>
                Демо QR
                <br />
                <span className="text-xs">Бодит QPay QR биш</span>
              </span>
            </div>
          ) : p.qrImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- base64 data URL from Verify.MN
            <img src={`data:image/png;base64,${p.qrImage}`} alt={`QPay QR — ${p.orderNo}`} className="size-full object-contain" />
          ) : null}
        </div>
        {p.urls.length > 0 && !p.mock && (
          <div className="space-y-2 md:hidden">
            <p className="text-sm text-muted-foreground">Банкны аппаар нээх</p>
            <ul className="grid grid-cols-3 gap-2">
              {p.urls.map((u) => (
                <li key={u.name}>
                  <a href={u.link} className="flex flex-col items-center gap-1 rounded-xl border p-2 text-center text-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element -- bank logos from qpay.mn */}
                    {u.logo && <img src={u.logo} alt="" className="size-8 rounded-lg" />}
                    {u.name}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="space-y-6">
        <dl className="grid grid-cols-2 gap-4 rounded-2xl border bg-card p-5 text-sm">
          <div>
            <dt className="text-muted-foreground">Төлөх дүн</dt>
            <dd className="text-2xl tabular-nums" data-testid="pay-amount">
              {formatMnt(p.amountMnt)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Захиалга</dt>
            <dd className="font-mono text-lg">{p.orderNo}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Хүлээн авагч</dt>
            <dd>{p.payee}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Бараа хадгалагдах хугацаа</dt>
            <dd className={expired ? "text-destructive" : "tabular-nums"} aria-live="off">
              {countdown ? (expired ? "Дууссан" : countdown.text) : "—"}
            </dd>
          </div>
        </dl>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Банкны аппаа нээгээд QPay-ээр QR кодыг уншуулна.</li>
          <li>Хүлээн авагч «{p.payee}» мөн дүн таарч байгааг шалгана.</li>
          <li>Төлсний дараа энэ хуудас автоматаар шинэчлэгдэнэ.</li>
        </ol>
        <p className="flex items-center gap-2 text-sm" role="status">
          <LoaderCircleIcon className="size-4 animate-spin text-caramel motion-reduce:animate-none" />
          Төлбөр хүлээж байна…
        </p>
        <div className="flex flex-wrap gap-3">
          <Button
            className="rounded-full"
            disabled={checking}
            onClick={async () => {
              setChecking(true);
              await check(true);
              setChecking(false);
            }}
          >
            <RefreshCwIcon /> Төлбөр шалгах
          </Button>
          <Button
            variant="outline"
            className="rounded-full"
            disabled={pendingAction}
            onClick={() => {
              if (confirm("Захиалгаа цуцлах уу? Бараа нөөцөд буцна.")) startAction(() => cancelOrderAction(p.orderId));
            }}
          >
            Цуцлах
          </Button>
          {p.mock && (
            <Button
              variant="secondary"
              className="rounded-full"
              disabled={pendingAction}
              onClick={() =>
                startAction(async () => {
                  const r = await mockPayAction(p.orderId);
                  if (!r.ok && r.message) toast.error(r.message);
                  await check(true);
                })
              }
            >
              Демо: төлбөр төлөгдсөн болгох
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Хугацаа дууссаны дараа төлбөр орж ирвэл бид нөөцийг дахин шалгаж захиалгыг баталгаажуулна; нөөц дууссан бол мөнгийг буцаана.
        </p>
      </div>
    </div>
  );
}
