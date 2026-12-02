import type { ReactNode } from "react";
import type { Countdown, CountdownPart } from "@/lib/event-countdown";
import { formatMomentShort } from "@/lib/ethiopian-datetime";
import { cn } from "@/lib/utils";

/** The frosted glass panel itself. */
export const GLASS_PANEL = "rounded-lg border border-white/15 bg-paper-ink/40 p-4 text-white backdrop-blur-md sm:p-5";

/**
 * The frosted countdown panel of the public pages: one dark glass panel with big white numbers in even columns (Days,
 * Hours, Min, Sec) and plain labels under them, no boxes or colons. It stays dark, so it reads over a photo or the event
 * page's hero in light and dark mode alike. Whoever renders it ticks the clock. Screen readers hear `label` (whole
 * minutes), never every second.
 */
export function CountdownGlass({ parts, label, caption, compact = false, className }: { parts: CountdownPart[]; label: string; caption?: ReactNode; compact?: boolean; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3", GLASS_PANEL, className)}>
      {caption && <p className="type-label m-0 uppercase tracking-widest text-white/75">{caption}</p>}
      <div className="grid grid-flow-col auto-cols-fr gap-2 text-center" role="timer" aria-live="off" aria-label={label}>
        {parts.map((part) => (
          <div key={part.label} className="flex flex-col items-center gap-1.5" aria-hidden="true">
            <span className={cn("font-semibold leading-none tabular-nums tracking-tight", compact ? "text-3xl sm:text-4xl" : "text-4xl sm:text-6xl")}>{String(part.value).padStart(2, "0")}</span>
            <span className="type-body-sm text-white/80">{part.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The frosted panel's words once nothing is counted: "Live now" with a pulsing dot and the end time, "Ended" or "Cancelled". */
export function CountdownStatus({ shown, endsAt, timeZone, className }: { shown: Countdown; endsAt: string | null; timeZone: string; className?: string }) {
  return (
    <div className={cn(GLASS_PANEL, className)} role="timer" aria-live="off">
      <p className="type-h2 m-0 flex items-center gap-2.5">
        {shown.tone === "live" && <span className="size-2.5 flex-none rounded-full bg-accent motion-safe:animate-pulse" aria-hidden="true" />}
        {shown.text}
      </p>
      {shown.tone === "live" && endsAt && <p className="type-body-sm m-0 mt-1 text-white/80">Ends {formatMomentShort(endsAt, timeZone)}</p>}
    </div>
  );
}
