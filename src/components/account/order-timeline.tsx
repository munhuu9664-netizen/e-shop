import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TimelineStep } from "@/server/account";

const fmt = new Intl.DateTimeFormat("mn-MN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ulaanbaatar" });

/** Vertical on mobile, horizontal from sm up. */
export function OrderTimeline({ steps }: { steps: TimelineStep[] }) {
  const current = steps.findLastIndex((s) => s.done);
  return (
    <ol className="grid gap-4 sm:grid-cols-4 sm:gap-2" aria-label="Захиалгын явц" data-testid="order-timeline">
      {steps.map((s, i) => (
        <li key={s.status} className="relative flex gap-3 sm:flex-col sm:gap-2" data-step={s.status} data-done={s.done} aria-current={i === current ? "step" : undefined}>
          {/* connector */}
          {i < steps.length - 1 && (
            <span
              aria-hidden
              className={cn(
                "absolute top-8 left-[0.9375rem] h-[calc(100%-1rem)] w-px sm:top-[0.9375rem] sm:left-8 sm:h-px sm:w-[calc(100%-1.5rem)]",
                steps[i + 1].done ? "bg-primary" : "bg-border",
              )}
            />
          )}
          <span
            className={cn(
              "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border text-xs",
              s.done ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground",
            )}
          >
            {s.done ? <CheckIcon className="size-4" /> : i + 1}
          </span>
          <span className="space-y-0.5 text-sm">
            <span className={cn("block", s.done ? "font-medium" : "text-muted-foreground")}>{s.label}</span>
            {s.at && <span className="block text-xs text-muted-foreground">{fmt.format(s.at)}</span>}
            {s.note && s.done && <span className="block text-xs text-muted-foreground">{s.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
