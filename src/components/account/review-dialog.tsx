"use client";

import { StarIcon } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { submitReviewAction, type FormState } from "@/server/account-actions";

type Existing = { rating: number; title: string; body: string } | null;
const RATING_LABEL = ["", "Муу", "Дунд зэрэг", "Болно", "Сайн", "Маш сайн"];

export function ReviewDialog({ productId, productName, existing }: { productId: number; productName: string; existing: Existing }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const r = await submitReviewAction(prev, fd);
    if (r?.ok) {
      toast.success(existing ? "Сэтгэгдэл шинэчлэгдлээ." : "Сэтгэгдэл нийтлэгдлээ. Баярлалаа!");
      setOpen(false);
    }
    return r;
  }, null);
  const shown = hover || rating;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant={existing ? "ghost" : "outline"} className="rounded-full" data-testid={`review-open-${productId}`} />}>
        {existing ? "Сэтгэгдэл засах" : "Сэтгэгдэл бичих"}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{existing ? "Сэтгэгдэл засах" : "Сэтгэгдэл бичих"}</DialogTitle>
          <DialogDescription>{productName}</DialogDescription>
        </DialogHeader>
        <form
          id={`review-form-${productId}`}
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            startTransition(() => action(fd));
          }}
          className="grid gap-4"
        >
          <input type="hidden" name="productId" value={productId} />
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Үнэлгээ</legend>
            <div className="flex items-center gap-3">
              <div className="flex" onMouseLeave={() => setHover(0)}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className="relative cursor-pointer p-0.5" onMouseEnter={() => setHover(n)}>
                    <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="peer sr-only" aria-label={`${n} од`} />
                    <StarIcon
                      className={cn("size-7 rounded-sm transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring", n <= shown ? "text-caramel" : "text-border")}
                      fill="currentColor"
                      strokeWidth={0}
                    />
                  </label>
                ))}
              </div>
              <span className="text-sm text-muted-foreground" aria-live="polite">
                {RATING_LABEL[shown]}
              </span>
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor={`review-title-${productId}`}>Гарчиг (заавал биш)</Label>
            <Input id={`review-title-${productId}`} name="title" maxLength={120} defaultValue={existing?.title} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`review-body-${productId}`}>Сэтгэгдэл</Label>
            <Textarea id={`review-body-${productId}`} name="body" rows={4} maxLength={2000} defaultValue={existing?.body} placeholder="Чанар, хэмжээ, өнгө нь ямар байсан бэ?" />
          </div>
          <p className="text-xs text-muted-foreground">Таны нэр «Нэр О.» хэлбэрээр харагдана. Имэйл хэзээ ч харагдахгүй.</p>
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
          <Button type="submit" form={`review-form-${productId}`} disabled={pending}>
            {pending ? "Илгээж байна…" : "Нийтлэх"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
