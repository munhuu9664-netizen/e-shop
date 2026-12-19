import Image from "next/image";

import { Logo } from "@/components/shop/logo";

export default function AuthLayout({ children }: LayoutProps<"/auth">) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-secondary lg:block">
        {/* Demo stock photo (public/placeholders/photos/CREDITS.md) — replace before launch. */}
        <Image src="/placeholders/photos/cove-boucle-lounge-chair-1.jpg" alt="" fill sizes="50vw" aria-hidden className="object-cover" />
        <figure className="absolute inset-x-12 bottom-12 space-y-3 rounded-2xl bg-background/80 p-8 backdrop-blur">
          <blockquote className="font-heading text-2xl leading-snug italic">
            «Гэр бол хамгийн чимээгүй тансаглал.»
          </blockquote>
          <figcaption className="text-sm text-muted-foreground">Жишээ эшлэл</figcaption>
        </figure>
      </aside>
      <main className="flex flex-col px-6 py-10 sm:px-12">
        <Logo />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  );
}
