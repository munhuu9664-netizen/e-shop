import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center gap-6 px-6 py-24 text-center">
      <p className="font-mono text-xs tracking-widest text-muted-foreground">404</p>
      <h1 className="text-5xl italic">Энэ өрөө хоосон байна</h1>
      <p className="max-w-md text-muted-foreground">Таны хайсан хуудас олдсонгүй. Магадгүй зөөгдсөн эсвэл хэзээ ч байгаагүй.</p>
      <Link href="/" className={cn(buttonVariants(), "rounded-full px-6")}>
        Нүүр хуудас руу
      </Link>
    </main>
  );
}
