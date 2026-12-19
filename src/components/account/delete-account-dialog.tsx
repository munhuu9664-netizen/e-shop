"use client";

import { TriangleAlertIcon } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAccountAction, type FormState } from "@/server/account-actions";

/** Confirmation by typing the email. On success the action signs out and redirects home. */
export function DeleteAccountDialog({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(deleteAccountAction, null);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className="rounded-full text-destructive hover:text-destructive" />}>Бүртгэл устгах</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Бүртгэлээ устгах уу?</DialogTitle>
          <DialogDescription>Энэ үйлдлийг буцаах боломжгүй.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900" role="note">
          <TriangleAlertIcon className="size-4 shrink-0" />
          <div className="space-y-1">
            <p>Нэвтрэх эрх, сагс, хадгалсан бараа, таны бичсэн сэтгэгдлүүд устна.</p>
            <p>Захиалгын бүртгэл (дүн, хүргэлтийн хаяг, eBarimt) нягтлан бодох бүртгэл, татварын шаардлагаар хадгалагдах боловч таны бүртгэлтэй холбоогүй болно.</p>
          </div>
        </div>
        <form
          id="delete-account-form"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            startTransition(() => action(fd));
          }}
          className="space-y-1.5"
        >
          <Label htmlFor="confirm-email">
            Баталгаажуулахын тулд <span className="font-mono">{email}</span> гэж бичнэ үү
          </Label>
          <Input id="confirm-email" name="confirm" autoComplete="off" required aria-invalid={!!state?.fields?.confirm} />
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
          <Button type="submit" form="delete-account-form" variant="destructive" disabled={pending}>
            {pending ? "Устгаж байна…" : "Бүрмөсөн устгах"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
