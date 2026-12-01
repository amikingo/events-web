"use client";

import { CircleX, Timer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CountdownGlass } from "@/components/marketplace/countdown-glass";
import { cn } from "@/lib/utils";
import { countdown, countdownParts } from "@/lib/event-countdown";
import type { Countdown, CountdownSchedule, CountdownView } from "@/lib/event-countdown";
import { useRecheckOnFocus } from "@/lib/use-recheck-on-focus";

const HOUR = 3_600_000;

const TONE = { upcoming: "text-text", live: "text-accent-text", over: "text-text-soft" } as const;

/**
 * The countdown's clock (see lib/event-countdown.ts): what to show now, and the time it was worked out against. Read only
 * and automatic: it ticks every second while counting down, flips at the exact end while live, and recomputes whenever
 * the tab comes back into view, always against the current time. New schedule props recompute it straight away.
 *
 * `initialNow` (from the server) keeps the first render the same on the server and in the browser; the device clock
 * takes over after mounting.
 */
export function useCountdown(schedule: CountdownSchedule, view: CountdownView, initialNow?: string): { shown: Countdown | null; now: number } {
  const [now, setNow] = useState(() => (initialNow ? Date.parse(initialNow) : Date.now()));
  const shown = countdown(schedule, view, now);
  const counting = shown?.target != null;
  const next = shown?.nextChangeAt ?? null;
  const { cancelled, startsAt, endsAt, doorsOpenAt } = schedule;

  useEffect(() => {
    const tick = () => setNow(Date.now());
    // Right away (the device clock takes over, or the schedule just changed); then every second while counting down,
    // or at the exact end while live.
    const first = setTimeout(tick, 0);
    const every = counting ? setInterval(tick, 1000) : undefined;
    const atEnd = !counting && next !== null ? setTimeout(tick, Math.min(Math.max(next - Date.now(), 0) + 50, HOUR)) : undefined;
    const onShow = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      clearTimeout(first);
      clearInterval(every);
      clearTimeout(atEnd);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [counting, next, cancelled, startsAt, endsAt, doorsOpenAt, view]);

  return { shown, now };
}

/**
 * The event page's countdown under the hero's schedule row. Before the start: the frosted panel with "Event starts in"
 * and Days, Hours, Min and Sec ticking. After: one line, "Live now", "Ended" or "Cancelled" (the hero shows the status
 * too). `panelClassName` places the panel; `className` the line.
 */
export function EventCountdown({
  schedule,
  view,
  initialNow,
  className,
  panelClassName,
}: {
  schedule: CountdownSchedule;
  view: CountdownView;
  initialNow?: string;
  className?: string;
  panelClassName?: string;
}) {
  const { shown, now } = useCountdown(schedule, view, initialNow);
  if (!shown) return null;
  if (shown.lead && shown.target !== null) {
    return <CountdownGlass className={panelClassName} caption={shown.lead} parts={countdownParts(shown.target - now, { alwaysDays: true })} label={shown.text} />;
  }
  const Icon = schedule.cancelled ? CircleX : Timer;
  return (
    <span role="timer" className={cn("inline-flex items-center gap-2 font-semibold", TONE[shown.tone], className)}>
      <Icon className="size-4 flex-none" aria-hidden="true" />
      {shown.text}
    </span>
  );
}

/**
 * The event page's countdown. The page is built on the server, so when the tab comes back into view (at most every 30
 * seconds) it asks the server for the page again: a reschedule or cancellation arrives as new props.
 */
export function EventPageCountdown({ schedule, now, className, panelClassName }: { schedule: CountdownSchedule; now: string; className?: string; panelClassName?: string }) {
  const router = useRouter();
  useRecheckOnFocus(() => router.refresh());
  return <EventCountdown schedule={schedule} view="event" initialNow={now} className={className} panelClassName={panelClassName} />;
}
