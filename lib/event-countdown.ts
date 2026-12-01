/**
 * The attendee countdown (1 December 2026), shared by the public event page and the one-ticket page. Pure: it takes the
 * schedule the organizer entered and the current time, and says what to show.
 *
 * | Moment                                   | Event page        | Ticket page                         |
 * |------------------------------------------|-------------------|-------------------------------------|
 * | Before doors open (doors before start)   | Event starts in … | Doors open in …                     |
 * | Doors open, not started                  | Event starts in … | Doors are open · Event starts in …  |
 * | Before the start, no earlier door time   | Event starts in … | Event starts in …                   |
 * | From the start up to the end             | Live now          | Live now                            |
 * | At or after the end                      | Ended             | Ended                               |
 * | Cancelled, at any point                  | Cancelled         | Cancelled                           |
 *
 * Cancelled wins over every time-based label. Closed sales or a sold-out event never mean Ended. The end itself counts
 * as ended (unlike `eventPhase` in lib/marketplace/event-state.ts, which the landing page cards use and is left as is).
 */

export interface CountdownSchedule {
  cancelled: boolean;
  startsAt: string | null;
  endsAt: string | null;
  doorsOpenAt?: string | null;
}

export type CountdownView = "event" | "ticket";

export interface Countdown {
  /** The whole label in words ("Event starts in 1 hr 30 min"): the single line, and what screen readers hear. */
  text: string;
  tone: "upcoming" | "live" | "over";
  /** The next moment the text changes (ms since the epoch), or null when it never will. */
  nextChangeAt: number | null;
  /** While counting down: the caption above the tiles ("Event starts in") and the moment counted to. Else null. */
  lead: string | null;
  target: number | null;
}

export interface CountdownPart {
  value: number;
  label: "Days" | "Hours" | "Min" | "Sec";
}

/**
 * What's left, in days, hours, minutes and seconds (rounded down). Days only while there are some, unless `alwaysDays`
 * (the public panel keeps four columns so its shape never jumps). Shared with the door.
 */
export function countdownParts(ms: number, { alwaysDays = false }: { alwaysDays?: boolean } = {}): CountdownPart[] {
  const total = Math.max(0, Math.floor(ms / 1000));
  const parts: CountdownPart[] = [
    { value: Math.floor(total / 86_400), label: "Days" },
    { value: Math.floor((total % 86_400) / 3600), label: "Hours" },
    { value: Math.floor((total % 3600) / 60), label: "Min" },
    { value: total % 60, label: "Sec" },
  ];
  return alwaysDays || parts[0]!.value > 0 ? parts : parts.slice(1);
}

const MINUTE = 60_000;

const at = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Time left in words: "45 min", "1 hr 30 min", "2 hr", "1 day 3 hr", "3 days". Minutes round up, so never "0 min". */
export function formatRemaining(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
  }
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  return hours ? `${plural(days, "day", "days")} ${hours} hr` : plural(days, "day", "days");
}

/** When the rounded-up minutes left until `target` next change: the next minute step, and at last `target` itself. */
const nextStep = (target: number, now: number): number => target - (Math.ceil((target - now) / MINUTE) - 1) * MINUTE;

/** What the countdown shows now, or null without a start date (only events never published have none). */
export function countdown(schedule: CountdownSchedule, view: CountdownView, now: number): Countdown | null {
  const settled = (text: string, tone: "live" | "over", nextChangeAt: number | null): Countdown => ({ text, tone, nextChangeAt, lead: null, target: null });
  const counting = (lead: string, target: number): Countdown => ({
    text: `${lead} ${formatRemaining(target - now)}`,
    tone: "upcoming",
    nextChangeAt: nextStep(target, now),
    lead,
    target,
  });

  if (schedule.cancelled) return settled("Cancelled", "over", null);
  const start = at(schedule.startsAt);
  if (start === null) return null;
  // Without an end, the event counts as over at its start, as the catalog does.
  const end = at(schedule.endsAt) ?? start;
  if (now >= end) return settled("Ended", "over", null);
  if (now >= start) return settled("Live now", "live", end);

  const doors = at(schedule.doorsOpenAt);
  if (doors !== null && doors < start && now >= doors) {
    // The doors are open: the ticket page says so; the event page keeps counting to the start.
    return view === "ticket" ? counting("Doors are open · Event starts in", start) : counting("Event starts in", start);
  }
  if (view === "ticket" && doors !== null && doors < start) return counting("Doors open in", doors);
  return counting("Event starts in", start);
}
