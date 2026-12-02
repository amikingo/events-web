import { cn } from "@/lib/utils";
import type { CountdownPart } from "@/lib/event-countdown";

/**
 * The door page's countdown as tiles, white on the darkened event cover: one block per unit (days only while there are
 * some), the number padded to two digits, a small label under it and a colon between blocks. The public pages use the
 * frosted panel instead (components/marketplace/countdown-glass.tsx). Whoever renders it ticks the clock; screen readers
 * hear `label`, not every second.
 */
export function CountdownTiles({ parts, label, className }: { parts: CountdownPart[]; label: string; className?: string }) {
  return (
    <div className={cn("flex items-start gap-2 sm:gap-3", className)} role="timer" aria-live="off" aria-label={label}>
      {parts.map((part, i) => (
        <div key={part.label} className="flex items-start gap-2 sm:gap-3" aria-hidden="true">
          {i > 0 && <span className="pt-2 text-3xl font-semibold leading-none opacity-40 sm:text-5xl">:</span>}
          <div className="flex min-w-[64px] flex-col items-center gap-1.5 rounded-md bg-white/10 px-3 py-3 sm:min-w-[88px] sm:px-4">
            <span className="text-4xl font-semibold leading-none tabular-nums tracking-tight sm:text-6xl">{String(part.value).padStart(2, "0")}</span>
            <span className="type-label opacity-70">{part.label}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
