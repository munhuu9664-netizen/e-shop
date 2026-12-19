"use client";

import { CheckIcon, PencilIcon } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateNameAction, type FormState } from "@/server/account-actions";

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const r = await updateNameAction(prev, fd);
    if (r?.ok) {
      toast.success("Нэр шинэчлэгдлээ.");
      setEditing(false);
    }
    return r;
  }, null);

  return (
    <div className="space-y-4 text-sm">
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            startTransition(() => action(fd));
          }}
          className="space-y-2"
        >
          <Label htmlFor="profile-name">Нэр</Label>
          <div className="flex gap-2">
            <Input id="profile-name" name="name" defaultValue={name} maxLength={80} required autoFocus aria-invalid={!!state?.fields?.name} />
            <Button type="submit" className="rounded-full" disabled={pending}>
              <CheckIcon /> Хадгалах
            </Button>
          </div>
          {state?.error && (
            <p className="text-xs text-destructive" role="alert">
              {state.error}
            </p>
          )}
          <button type="button" className="text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={() => setEditing(false)}>
            Болих
          </button>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground">Нэр</p>
            <p className="text-base" data-testid="profile-name">
              {name || "—"}
            </p>
          </div>
          <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setEditing(true)}>
            <PencilIcon /> Засах
          </Button>
        </div>
      )}
      <div>
        <p className="text-xs text-muted-foreground">Имэйл</p>
        <p className="break-all">{email}</p>
      </div>
    </div>
  );
}
