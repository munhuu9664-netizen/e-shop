"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Scroll-driven day → night hero (sticky inside a 200svh track).
 * Progress is written to a CSS variable (--p, 0…1) without React re-renders;
 * `data-night` flips text/button colours past the midpoint.
 * prefers-reduced-motion: no scroll effect, the scene stays in daylight.
 */
export function HeroScroll({ scene, children }: { scene: ReactNode; children: ReactNode }) {
  const track = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    const update = () => {
      frame = 0;
      if (reduce.matches) {
        el.style.setProperty("--p", "0");
        el.dataset.night = "false";
        return;
      }
      const rect = el.getBoundingClientRect();
      const distance = rect.height - window.innerHeight;
      const p = distance > 0 ? Math.min(1, Math.max(0, -rect.top / distance)) : 0;
      el.style.setProperty("--p", p.toFixed(3));
      el.dataset.night = String(p > 0.55);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    reduce.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      reduce.removeEventListener("change", update);
    };
  }, []);

  return (
    <section ref={track} data-night="false" className="group/hero relative h-[200svh] motion-reduce:h-auto" style={{ "--p": 0 } as React.CSSProperties}>
      <div className="sticky top-16 h-[calc(100svh-4rem)] overflow-hidden motion-reduce:relative motion-reduce:top-0">
        {scene}
        {/* Night: deep blue multiply + warm lamp glow, both driven by --p */}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[oklch(0.22_0.04_265)] mix-blend-multiply" style={{ opacity: "calc(var(--p) * 0.82)" }} />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 mix-blend-screen"
          style={{ opacity: "var(--p)", background: "radial-gradient(40% 35% at 72% 42%, oklch(0.72 0.12 65 / 0.55), transparent 70%)" }}
        />
        <div className="relative h-full transition-colors duration-500 group-data-[night=true]/hero:text-[oklch(0.95_0.012_75)]">{children}</div>
      </div>
    </section>
  );
}
