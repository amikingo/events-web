import { cn } from "@/lib/utils";
import type { CountdownPart } from "@/lib/event-countdown";

const TONE = {
  /** The door: white on the darkened event cover. */
  dark: { tile: "bg-white/10", label: "opacity-70", colon: "opacity-40" },
  /** The public pages: theme colours, right in light and dark mode. */
  surface: { tile: "border border-border bg-surface-2 text-text", label: "text-text-soft", colon: "text-text-faint" },
} as const;

const SIZE = {
  lg: { gap: "gap-2 sm:gap-3", tile: "min-w-[64px] px-3 py-3 sm:min-w-[88px] sm:px-4", number: "text-4xl sm:text-6xl", colon: "pt-2 text-3xl sm:text-5xl" },
  md: { gap: "gap-1.5 sm:gap-2.5", tile: "min-w-[56px] px-2.5 py-2.5 sm:min-w-[76px] sm:px-3", number: "text-3xl sm:text-5xl", colon: "pt-1.5 text-2xl sm:text-4xl" },
} as const;

/**
 * A countdown as tiles: one block per unit (days only while there are some), the number padded to two digits, a small
 * label under it and a colon between blocks. Drawn by the door page and the attendee countdown alike; whoever renders
 * it ticks the clock. Screen readers hear `label`, not every second.
 */
export function CountdownTiles({ parts, label, tone = "surface", size = "md", className }: { parts: CountdownPart[]; label: string; tone?: keyof typeof TONE; size?: keyof typeof SIZE; className?: string }) {
  const t = TONE[tone];
  const s = SIZE[size];
  return (
    <div className={cn("flex items-start", s.gap, className)} role="timer" aria-live="off" aria-label={label}>
      {parts.map((part, i) => (
        <div key={part.label} className={cn("flex items-start", s.gap)} aria-hidden="true">
          {i > 0 && <span className={cn("font-semibold leading-none", s.colon, t.colon)}>:</span>}
          <div className={cn("flex flex-col items-center gap-1.5 rounded-md", s.tile, t.tile)}>
            <span className={cn("font-semibold leading-none tabular-nums tracking-tight", s.number)}>{String(part.value).padStart(2, "0")}</span>
            <span className={cn("type-label", t.label)}>{part.label}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
