"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { authClient } from "@/lib/auth/client";
import { safeNext } from "@/lib/auth/safe-next";
import { authErrorMessage, unwrap } from "./auth-errors";
import { GoogleButton } from "./google-button";

const schema = z.object({
  email: z.email("Имэйл хаяг буруу байна."),
  password: z.string().min(1, "Нууц үгээ оруулна уу."),
});

export function SignInForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const parsed = schema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setPending(true);
    try {
      unwrap(await authClient.signIn.email(parsed.data));
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(authErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl italic">Тавтай морил</h1>
        <p className="text-sm text-muted-foreground">Бүртгэлээрээ нэвтэрнэ үү.</p>
      </div>
      <GoogleButton next={next} />
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <Separator className="flex-1" /> эсвэл <Separator className="flex-1" />
      </div>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="email">Имэйл</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Нууц үг</Label>
            <Link href="/auth/forgot-password" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
              Нууц үгээ мартсан уу?
            </Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full rounded-full" disabled={pending}>
          {pending ? "Нэвтэрч байна…" : "Нэвтрэх"}
        </Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        Бүртгэлгүй юу?{" "}
        <Link href={`/auth/sign-up?next=${encodeURIComponent(next)}`} className="text-foreground underline underline-offset-4">
          Бүртгүүлэх
        </Link>
      </p>
    </div>
  );
}
