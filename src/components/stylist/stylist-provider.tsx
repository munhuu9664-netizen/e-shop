"use client";

import { FingerprintProvider } from "@fingerprint/react";
import { SparklesIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useCompare } from "@/lib/compare-store";
import { cn } from "@/lib/utils";
import { StylistPanel } from "./stylist-panel";

type Ctx = { open: (draft?: string) => void };
const StylistContext = createContext<Ctx | null>(null);

export function useStylist(): Ctx {
  const ctx = useContext(StylistContext);
  if (!ctx) throw new Error("useStylist must be used inside <StylistProvider>");
  return ctx;
}

const FP_KEY = process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY;
const FP_REGION = process.env.NEXT_PUBLIC_FINGERPRINT_REGION as "us" | "eu" | "ap" | undefined;

/**
 * Floating stylist launcher + panel for every shop page. The panel (and the Fingerprint
 * agent) mount on first open and then stay mounted, hidden when closed, so the
 * conversation survives navigation within the shop.
 */
export function StylistProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [draft, setDraft] = useState<{ text: string; n: number } | null>(null);

  const open = useCallback((text?: string) => {
    setMounted(true);
    setOpen(true);
    if (text) setDraft((d) => ({ text, n: (d?.n ?? 0) + 1 }));
  }, []);
  const value = useMemo(() => ({ open }), [open]);

  const panel = mounted && <StylistPanel open={isOpen} onClose={() => setOpen(false)} draft={draft} />;

  return (
    <StylistContext value={value}>
      {children}
      {!isOpen && (
        // usePathname needs a Suspense boundary under cacheComponents; the fallback is the same button.
        <Suspense fallback={<LauncherButton onClick={() => open()} raised={false} />}>
          <Launcher onClick={() => open()} />
        </Suspense>
      )}
      {FP_KEY ? (
        mounted && (
          <FingerprintProvider apiKey={FP_KEY} region={FP_REGION}>
            {panel}
          </FingerprintProvider>
        )
      ) : (
        panel
      )}
    </StylistContext>
  );
}

function Launcher({ onClick }: { onClick: () => void }) {
  const { items } = useCompare();
  const pathname = usePathname();
  // Sit above the compare tray when it is shown.
  return <LauncherButton onClick={onClick} raised={items.length > 0 && pathname !== "/compare"} />;
}

function LauncherButton({ onClick, raised }: { onClick: () => void; raised: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="AI стилисттэй ярилцах"
      data-testid="stylist-launcher"
      className={cn(
        "fixed right-4 z-40 flex h-12 items-center gap-2 rounded-full bg-primary px-4 text-sm text-primary-foreground shadow-lg transition-[bottom] hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:right-6",
        raised ? "bottom-24" : "bottom-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-6",
      )}
    >
      <SparklesIcon className="size-4" aria-hidden />
      <span className="hidden sm:inline">Стилист</span>
    </button>
  );
}

/** Opens the stylist for `?stylist=1` links (search box, home teaser), then drops the param. Render inside <Suspense>. */
export function StylistUrlOpener() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { open } = useStylist();
  const flag = params.get("stylist");
  useEffect(() => {
    if (flag !== "1") return;
    open();
    const rest = new URLSearchParams(params);
    rest.delete("stylist");
    const qs = rest.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [flag, open, params, pathname, router]);
  return null;
}
