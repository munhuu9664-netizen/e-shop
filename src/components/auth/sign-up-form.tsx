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
  name: z.string().trim().min(1, "Нэрээ оруулна уу.").max(80),
  email: z.email("Имэйл хаяг буруу байна."),
  password: z.string().min(8, "Нууц үг хамгийн багадаа 8 тэмдэгт байх ёстой.").max(128),
});

export function SignUpForm() {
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
      unwrap(await authClient.signUp.email(parsed.data));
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
        <h1 className="text-3xl italic">Бүртгүүлэх</h1>
        <p className="text-sm text-muted-foreground">Захиалгаа хянах, хадгалсан бараагаа харахад бүртгэл хэрэгтэй.</p>
      </div>
      <GoogleButton next={next} />
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <Separator className="flex-1" /> эсвэл <Separator className="flex-1" />
      </div>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="name">Нэр</Label>
          <Input id="name" name="name" autoComplete="name" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Имэйл</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Нууц үг</Label>
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          <p className="text-xs text-muted-foreground">Хамгийн багадаа 8 тэмдэгт.</p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full rounded-full" disabled={pending}>
          {pending ? "Үүсгэж байна…" : "Бүртгэл үүсгэх"}
        </Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        Бүртгэлтэй юу?{" "}
        <Link href={`/auth/sign-in?next=${encodeURIComponent(next)}`} className="text-foreground underline underline-offset-4">
          Нэвтрэх
        </Link>
      </p>
    </div>
  );
}
