"use client";

import Link from "next/link";
import { useEffect } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shared body of the error boundaries: no stack or message is shown, only the digest to quote. */
export function ErrorView({ error, retry, homeHref = "/", homeLabel = "Нүүр хуудас руу" }: { error: unknown; retry: () => void; homeHref?: string; homeLabel?: string }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = typeof error === "object" && error !== null && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center gap-6 px-6 py-24 text-center" role="alert">
      <p className="font-mono text-xs tracking-widest text-muted-foreground">АЛДАА</p>
      <h1 className="text-4xl italic sm:text-5xl">Ямар нэг зүйл буруу боллоо</h1>
      <p className="max-w-md text-muted-foreground">
        Хуудсыг ачаалж чадсангүй. Дахин оролдоно уу; асуудал давтагдвал бидэнд мэдэгдээрэй.
        {digest && (
          <>
            <br />
            <span className="font-mono text-xs">Код: {digest}</span>
          </>
        )}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => retry()} className={cn(buttonVariants(), "rounded-full px-6")}>
          Дахин оролдох
        </button>
        <Link href={homeHref} className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-6")}>
          {homeLabel}
        </Link>
      </div>
    </main>
  );
}
