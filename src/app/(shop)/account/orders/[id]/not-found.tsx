import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Same page for "does not exist" and "belongs to someone else" (no order enumeration).
export default function OrderNotFound() {
  return (
    <div className="flex flex-col items-center gap-5 py-16 text-center">
      <p className="font-mono text-xs tracking-widest text-muted-foreground">404</p>
      <h1 className="text-4xl italic">Захиалга олдсонгүй</h1>
      <p className="max-w-md text-muted-foreground">Энэ дугаартай захиалга таны бүртгэлд алга. Дугаараа шалгаад дахин оролдоно уу.</p>
      <Link href="/account/orders" className={cn(buttonVariants(), "rounded-full px-6")}>
        Миний захиалгууд
      </Link>
    </div>
  );
}
