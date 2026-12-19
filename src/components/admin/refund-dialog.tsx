"use client";

import { TriangleAlertIcon } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMnt } from "@/lib/money";
import { refundAction, type ActionState } from "@/server/admin-actions";

type Item = { id: number; name: string; qty: number; restocked: number; unitPrice: number };

/**
 * Records a refund the admin has ALREADY made by bank transfer (C3/C4): this button moves no
 * money. Amount ≤ what is left; the bank reference must be unique; chosen lines go back to stock.
 */
export function RefundDialog({ orderId, remaining, items, allowRestock }: { orderId: number; remaining: number; items: Item[]; allowRestock: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await refundAction(prev, fd);
    if (r?.ok) {
      toast.success("Буцаалт бүртгэгдлээ.");
      setOpen(false);
    }
    return r;
  }, null);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className="rounded-full" data-testid="refund-open" />}>Буцаалт бүртгэх</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Буцаалт бүртгэх</DialogTitle>
          <DialogDescription>Буцаах боломжтой үлдэгдэл: {formatMnt(remaining)}</DialogDescription>
        </DialogHeader>
        <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900" role="note">
          <TriangleAlertIcon className="size-4 shrink-0" />
          Энэ товч мөнгө шилжүүлэхгүй. Эхлээд банкаар хэрэглэгч рүү шилжүүлээд, гүйлгээний дугаарыг энд бүртгэнэ. Дансны дугаарыг системд хадгалахгүй.
        </p>
        <form
          // Manual dispatch: a form `action` would reset the fields on a validation error.
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            startTransition(() => action(fd));
          }}
          className="grid gap-3"
          id="refund-form"
        >
          <input type="hidden" name="orderId" value={orderId} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="amount">Дүн (₮)</Label>
              <Input id="amount" name="amount" inputMode="numeric" required defaultValue={remaining} aria-invalid={!!state?.fields?.amount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bankReference">Банкны гүйлгээний дугаар</Label>
              <Input id="bankReference" name="bankReference" required maxLength={100} aria-invalid={!!state?.fields?.bankReference} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reason">Шалтгаан</Label>
            <Textarea id="reason" name="reason" required maxLength={500} rows={2} aria-invalid={!!state?.fields?.reason} />
          </div>
          {allowRestock && items.some((i) => i.qty > i.restocked) && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Нөөцөд буцаах</legend>
              {items
                .filter((i) => i.qty > i.restocked)
                .map((i) => (
                  <label key={i.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">
                      {i.name} <span className="text-muted-foreground">({i.qty - i.restocked} боломжтой)</span>
                    </span>
                    <Input type="number" name={`restock-${i.id}`} min={0} max={i.qty - i.restocked} defaultValue={0} className="w-20" aria-label={`${i.name} нөөцөд буцаах тоо`} />
                  </label>
                ))}
            </fieldset>
          )}
          {state?.error && (
            <p className="text-sm text-destructive" role="alert">
              {state.error}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Болих
          </Button>
          <Button type="submit" form="refund-form" disabled={pending}>
            Бүртгэх
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
