"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";
import { authErrorMessage, unwrap } from "./auth-errors";

const emailSchema = z.object({ email: z.email("Имэйл хаяг буруу байна.") });
const resetSchema = z.object({
  otp: z.string().trim().regex(/^\d{4,8}$/, "Имэйлээр ирсэн кодыг оруулна уу."),
  password: z.string().min(8, "Нууц үг хамгийн багадаа 8 тэмдэгт байх ёстой.").max(128),
});

/** Email OTP password reset: 1) request a code, 2) code + new password. */
export function ForgotPasswordForm() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function requestCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const parsed = emailSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setPending(true);
    try {
      unwrap(await authClient.emailOtp.requestPasswordReset({ email: parsed.data.email }));
      setEmail(parsed.data.email);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function resetPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email) return;
    setError(null);
    const parsed = resetSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setPending(true);
    try {
      unwrap(await authClient.emailOtp.resetPassword({ email, otp: parsed.data.otp, password: parsed.data.password }));
      toast.success("Нууц үг шинэчлэгдлээ. Шинэ нууц үгээрээ нэвтэрнэ үү.");
      router.replace("/auth/sign-in");
    } catch (err) {
      setError(authErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl italic">Нууц үг сэргээх</h1>
        <p className="text-sm text-muted-foreground">
          {email
            ? `${email} хаяг руу баталгаажуулах код илгээлээ. Бүртгэлтэй хаяг бол хэдэн минутын дотор ирнэ.`
            : "Бүртгэлтэй имэйл хаягаа оруулна уу. Бид нэг удаагийн код илгээнэ."}
        </p>
      </div>

      {!email ? (
        <form onSubmit={requestCode} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="email">Имэйл</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full rounded-full" disabled={pending}>
            {pending ? "Илгээж байна…" : "Код авах"}
          </Button>
        </form>
      ) : (
        <form onSubmit={resetPassword} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="otp">Баталгаажуулах код</Label>
            <Input id="otp" name="otp" inputMode="numeric" autoComplete="one-time-code" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Шинэ нууц үг</Label>
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full rounded-full" disabled={pending}>
            {pending ? "Шинэчилж байна…" : "Нууц үг шинэчлэх"}
          </Button>
          <button type="button" className="w-full text-sm text-muted-foreground underline-offset-4 hover:underline" onClick={() => setEmail(null)}>
            Өөр имэйл ашиглах
          </button>
        </form>
      )}

      <p className="text-center text-sm text-muted-foreground">
        <Link href="/auth/sign-in" className="text-foreground underline underline-offset-4">
          Нэвтрэх хуудас руу буцах
        </Link>
      </p>
    </div>
  );
}
