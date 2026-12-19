"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useContext, useMemo, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { MAX_LINE_QTY } from "@/lib/cart-limits";
import type { ActionResult, CartLine, ShopState } from "@/lib/shop-types";
import { addToCart, setCartQty, toggleWishlist } from "@/server/shop-actions";

type Op =
  | { type: "add"; line: CartLine }
  | { type: "qty"; variantId: number; qty: number }
  | { type: "wish"; productId: number; on: boolean };

function applyOp(s: ShopState, op: Op): ShopState {
  switch (op.type) {
    case "add": {
      const cap = Math.min(MAX_LINE_QTY, op.line.stock);
      const found = s.lines.some((l) => l.variantId === op.line.variantId);
      const lines = found
        ? s.lines.map((l) => (l.variantId === op.line.variantId ? { ...l, qty: Math.min(l.qty + op.line.qty, cap) } : l))
        : [...s.lines, { ...op.line, qty: Math.min(op.line.qty, cap) }];
      return { ...s, lines };
    }
    case "qty":
      return {
        ...s,
        lines: op.qty <= 0 ? s.lines.filter((l) => l.variantId !== op.variantId) : s.lines.map((l) => (l.variantId === op.variantId ? { ...l, qty: op.qty } : l)),
      };
    case "wish":
      return { ...s, wishlist: op.on ? [op.productId, ...s.wishlist.filter((id) => id !== op.productId)] : s.wishlist.filter((id) => id !== op.productId) };
  }
}

type Ctx = {
  statePromise: Promise<ShopState>;
  local: { src: Promise<ShopState>; state: ShopState } | null;
  ops: Op[];
  pending: boolean;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  add: (line: CartLine, opts?: { openDrawer?: boolean }) => void;
  setQty: (variantId: number, qty: number) => void;
  setWish: (productId: number, on: boolean) => void;
};

const ShopContext = createContext<Ctx | null>(null);

/**
 * Holds the server state promise from the layout (read with `use` inside Suspense, so the
 * static shell is unaffected), the last state returned by an action, and optimistic ops
 * that React drops automatically when the action's transition ends (rollback on failure).
 */
export function ShopProvider({ statePromise, children }: { statePromise: Promise<ShopState>; children: ReactNode }) {
  const router = useRouter();
  const [local, setLocal] = useState<Ctx["local"]>(null);
  const [ops, addOp] = useOptimistic<Op[], Op>([], (list, op) => [...list, op]);
  const [pending, startTransition] = useTransition();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const run = useCallback(
    (op: Op, action: () => Promise<ActionResult>, onOk?: () => void) => {
      startTransition(async () => {
        addOp(op);
        let r: ActionResult;
        try {
          r = await action();
        } catch {
          r = { ok: false, error: "Сүлжээний алдаа. Дахин оролдоно уу." };
        }
        if (r.ok) {
          setLocal({ src: statePromise, state: r.state });
          if (r.message) toast.info(r.message);
          onOk?.();
        } else if (r.needsAuth) {
          toast.info(r.error);
          // Read at click time (usePathname would make the provider block prerendering).
          router.push(`/auth/sign-in?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        } else {
          toast.error(r.error);
        }
      });
    },
    [addOp, router, statePromise],
  );

  const value = useMemo<Ctx>(
    () => ({
      statePromise,
      local,
      ops,
      pending,
      drawerOpen,
      setDrawerOpen,
      add: (line, opts) => {
        if (opts?.openDrawer) setDrawerOpen(true);
        run({ type: "add", line }, () => addToCart(line.variantId, line.qty));
      },
      setQty: (variantId, qty) => run({ type: "qty", variantId, qty }, () => setCartQty(variantId, qty)),
      setWish: (productId, on) =>
        run({ type: "wish", productId, on }, () => toggleWishlist(productId, on), () => toast.success(on ? "Хадгалагдлаа." : "Хадгалснаас хасагдлаа.")),
    }),
    [statePromise, local, ops, pending, drawerOpen, run],
  );

  return <ShopContext value={value}>{children}</ShopContext>;
}

export function useShopActions() {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShopActions must be used inside <ShopProvider>");
  return ctx;
}

/** Suspends until the server state arrives; wrap callers in <Suspense>. */
export function useShopState(): ShopState {
  const ctx = useShopActions();
  const base = use(ctx.statePromise);
  const state = ctx.local && ctx.local.src === ctx.statePromise ? ctx.local.state : base;
  return ctx.ops.reduce(applyOp, state);
}
