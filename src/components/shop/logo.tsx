import Link from "next/link";
import { STORE_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Arched-handle bag mark (same artwork as src/app/icon.svg). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="64" height="64" rx="14" className="fill-primary" />
      <path
        d="M24 26v-4a8 8 0 0 1 16 0v4"
        fill="none"
        className="stroke-secondary"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path d="M17 26h30l-2.6 22.4A4 4 0 0 1 40.4 52H23.6a4 4 0 0 1-4-3.6Z" className="fill-secondary" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2.5", className)} aria-label={STORE_NAME}>
      <LogoMark />
      <span className="font-heading text-2xl italic tracking-tight">{STORE_NAME}</span>
    </Link>
  );
}
