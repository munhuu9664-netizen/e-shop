"use client";

import "./globals.css";

// Replaces the root layout when it fails: own <html>/<body>, no fonts or providers.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";
  return (
    <html lang="mn">
      <body className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background px-6 text-center text-foreground">
        <title>Алдаа · Maison</title>
        <p className="font-mono text-xs tracking-widest text-muted-foreground">АЛДАА</p>
        <h1 className="font-serif text-4xl italic">Ямар нэг зүйл буруу боллоо</h1>
        <p className="max-w-md text-muted-foreground">
          Сайтыг ачаалж чадсангүй. Түр хүлээгээд дахин оролдоно уу.
          {digest && <span className="mt-2 block font-mono text-xs">Код: {digest}</span>}
        </p>
        <button type="button" onClick={() => retry()} className="rounded-full bg-primary px-6 py-2.5 text-sm text-primary-foreground">
          Дахин оролдох
        </button>
      </body>
    </html>
  );
}
