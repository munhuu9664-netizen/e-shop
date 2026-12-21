"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { advanceOrderAction, cancelPendingAction, resendOrderEmailAction, type ActionState } from "@/server/admin-actions";

const NEXT_LABEL = { processing: "Бэлтгэж эхлэх", shipped: "Хүргэлтэд гаргах", delivered: "Хүргэгдсэн гэж тэмдэглэх" } as const;

/** Shows only the step the state machine allows from the current status. */
export function FulfilmentActions({ orderId, next }: { orderId: number; next: "processing" | "shipped" | "delivered" | null }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await advanceOrderAction(prev, fd);
    if (r?.ok) toast.success("Төлөв шинэчлэгдлээ.");
    return r;
  }, null);
  if (!next) return null;

  if (next === "shipped") {
    return (
      <form
        // Manual dispatch keeps typed values if the server refuses (a form action resets them).
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => action(fd));
        }}
        className="space-y-3 rounded-2xl border bg-card p-5"
        data-testid="ship-form"
      >
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="to" value="shipped" />
        <h2 className="font-medium">Хүргэлтэд гаргах</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="carrier">Тээвэрлэгч / жолооч</Label>
            <Input id="carrier" name="carrier" required maxLength={100} placeholder="Өөрийн жолооч" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trackingNumber">Tracking / утас</Label>
            <Input id="trackingNumber" name="trackingNumber" required maxLength={100} aria-invalid={!!state?.fields?.trackingNumber} />
          </div>
        </div>
        {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
        <Button type="submit" disabled={pending} className="rounded-full">
          {NEXT_LABEL.shipped}
        </Button>
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="to" value={next} />
      <Button type="submit" disabled={pending} className="rounded-full">
        {NEXT_LABEL[next]}
      </Button>
      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
    </form>
  );
}

export function CancelPendingButton({ orderId }: { orderId: number }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className="rounded-full" />}>Захиалга цуцлах</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Төлөгдөөгүй захиалгыг цуцлах уу?</DialogTitle>
          <DialogDescription>
            Нөөц буцаж нэмэгдэнэ. QPay нэхэмжлэхийг цуцлах API байхгүй тул хэрэглэгч хожуу төлбөл систем 24 цаг хянаж, нөөц хүрэлцвэл дахин баталгаажуулна; эс бөгөөс «буцаах шаардлагатай» гэж тэмдэглэнэ.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Болих
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await cancelPendingAction(orderId);
                if (r?.ok) {
                  toast.success("Захиалга цуцлагдлаа.");
                  setOpen(false);
                } else toast.error(r?.error ?? "Алдаа гарлаа.");
              })
            }
          >
            Цуцлах
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Send again": queues a fresh copy; the log below shows when it really went out. */
export function ResendEmailButton({ orderId, kind, label }: { orderId: number; kind: "order_confirmation" | "order_shipped" | "order_delivered"; label: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="rounded-full"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await resendOrderEmailAction({ orderId, kind });
          if (r?.ok) toast.success("Имэйл илгээх дараалалд орлоо.");
          else toast.error(r?.error ?? "Алдаа гарлаа.");
        })
      }
    >
      {label}
    </Button>
  );
}
