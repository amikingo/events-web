"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock, MapPin } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { ScheduleIcon } from "@/components/ui/icons";
import { LazyImage } from "@/components/ui/lazy-image";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { TextLink } from "@/components/ui/text-link";
import { assetUrl } from "@/lib/api-client";
import { describeApiError } from "@/lib/api/errors";
import { listAllEvents } from "@/lib/api/events";
import type { StaffEvent } from "@/lib/api/events";
import { ETH_MONTHS, GREG_MONTHS, ethMonthLength, ethiopianToJDN, formatJDN, gregorianToJDN, jdnToEthiopian, jdnToGregorian, weekdayOfJDN } from "@/lib/calendar";
import type { CalendarSystem } from "@/lib/calendar";
import { ethiopianClockText, localMoment } from "@/lib/ethiopian-datetime";
import { formatTime } from "@/lib/format";
import { eventQk } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** The longest stretch one event is drawn over, so a wrong end date can't fill the calendar for years. */
const MAX_DAYS = 62;
/** Rows of events in a week before "+2 more". */
const LANES = 2;

interface Month {
  year: number;
  month: number;
}

/** The month a day belongs to, in the chosen calendar. */
function monthOf(jdn: number, calendar: CalendarSystem): Month {
  const { year, month } = calendar === "ec" ? jdnToEthiopian(jdn) : jdnToGregorian(jdn);
  return { year, month };
}

/** The Ethiopian year has 13 months, the Gregorian 12. */
function shift({ year, month }: Month, by: 1 | -1, calendar: CalendarSystem): Month {
  const months = calendar === "ec" ? 13 : 12;
  const next = month + by;
  if (next < 1) return { year: year - 1, month: months };
  if (next > months) return { year: year + 1, month: 1 };
  return { year, month: next };
}

function daysOf(month: Month, calendar: CalendarSystem): number[] {
  const first = calendar === "ec" ? ethiopianToJDN(month.year, month.month, 1) : gregorianToJDN(month.year, month.month, 1);
  const next = shift(month, 1, "gc");
  const length = calendar === "ec" ? ethMonthLength(month.year, month.month) : gregorianToJDN(next.year, next.month, 1) - first;
  return Array.from({ length }, (_, i) => first + i);
}

const title = ({ year, month }: Month, calendar: CalendarSystem) => `${(calendar === "ec" ? ETH_MONTHS : GREG_MONTHS)[month - 1]} ${year}`;

/** "Nov 28" or "Hidar 19": a day without its year. */
function shortDay(jdn: number, calendar: CalendarSystem): string {
  return formatJDN(jdn, calendar).replace(/, \d+$/, "");
}

const dayNumber = (jdn: number, calendar: CalendarSystem) => (calendar === "ec" ? jdnToEthiopian(jdn) : jdnToGregorian(jdn)).day;

/** "9:00 AM", on the clock where the event happens. */
function startTime(event: StaffEvent): string {
  const local = localMoment(event.starts_at!, event.timezone);
  return formatTime(`${local.hour}:${local.minute}`);
}

const dayOf = (iso: string, timeZone: string) => {
  const local = localMoment(iso, timeZone);
  return gregorianToJDN(local.year, local.month, local.day);
};

/** The days an event is on, in its own timezone. A night that ends before 6 AM belongs to the day it started. */
function eventDays(event: StaffEvent): number[] {
  if (!event.starts_at) return [];
  const first = dayOf(event.starts_at, event.timezone);
  const end = event.ends_at ? new Date(Date.parse(event.ends_at) - 6 * 3_600_000).toISOString() : null;
  const last = end ? Math.min(Math.max(first, dayOf(end, event.timezone)), first + MAX_DAYS - 1) : first;
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

interface Dated {
  event: StaffEvent;
  days: number[];
}

/** One event's stretch within one week: columns `from` to `to`, on row `lane`. */
interface Bar {
  event: StaffEvent;
  from: number;
  to: number;
  lane: number;
  /** Whether the event begins and ends inside this stretch, or runs on from or into another week. */
  starts: boolean;
  ends: boolean;
  long: boolean;
}

/** A week's events as bars, each on the highest row free for all its days; earlier and longer ones go first. */
function barsOf(week: number[], dated: Dated[]): Bar[] {
  const stretches = dated.flatMap(({ event, days }) => {
    const columns = week.flatMap((day, column) => (days.includes(day) ? [column] : []));
    if (columns.length === 0) return [];
    const from = columns[0]!;
    const to = columns[columns.length - 1]!;
    return [{ event, from, to, starts: week[from] === days[0], ends: week[to] === days[days.length - 1], long: days.length > 1 }];
  });
  // `dated` is in start order, which the sort keeps for equal stretches.
  stretches.sort((a, b) => a.from - b.from || b.to - b.from - (a.to - a.from));
  const taken: number[] = [];
  return stretches.map((stretch) => {
    const free = taken.findIndex((end) => end < stretch.from);
    const lane = free === -1 ? taken.length : free;
    taken[lane] = stretch.to;
    return { ...stretch, lane };
  });
}

/** The event's photo; without one (or when it can't load) a tinted tile with its first letter. */
function Thumb({ event }: { event: StaffEvent }) {
  const url = event.cover ? assetUrl(event.cover.url) : null;
  const [failed, setFailed] = useState<string | null>(null);
  if (url && failed !== url) return <LazyImage src={url} alt="" onError={() => setFailed(url)} className="size-12 shrink-0 rounded-thumb" />;
  return (
    <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-thumb bg-accent/10 type-h2 uppercase text-accent-text">
      {Array.from(event.name.trim())[0]}
    </span>
  );
}

/** One line of an event's details in the side panel. */
function Detail({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-1.5 type-body-sm text-text-soft [&_svg]:mt-0.5 [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-text-faint">
      {icon}
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

interface EventsCalendarProps {
  organizationId: string;
  /** Decides which day is today. */
  timeZone: string;
  venueName: (id: string | null) => string;
  onOpen: (eventId: string) => void;
  /** The List / Calendar switch. */
  viewSwitch: ReactNode;
  /** The page's own actions (New event). */
  actions?: ReactNode;
}

/**
 * The organization's events on a month, in the Ethiopian or the Gregorian calendar, each day carrying both dates,
 * with the chosen day's (or the whole month's) events beside it. An event over several days is one bar across them.
 * The library has no month view, so the grid of days is drawn here, with the library's controls around it.
 */
export function EventsCalendar({ organizationId, timeZone, venueName, onOpen, viewSwitch, actions }: EventsCalendarProps) {
  const query = useQuery({ queryKey: eventQk.everyone(organizationId), queryFn: ({ signal }) => listAllEvents(organizationId, signal) });
  const [today] = useState(() => dayOf(new Date().toISOString(), timeZone));
  const [calendar, setCalendar] = useState<CalendarSystem>("ec");
  const [month, setMonth] = useState<Month>(() => monthOf(today, "ec"));
  const [selected, setSelected] = useState<number | null>(null);

  if (query.isError) {
    return (
      <EmptyState size="lg" tone="danger" title="We couldn't load the events" description={describeApiError(query.error, "event")} actions={<Button onClick={() => void query.refetch()}>Try again</Button>} />
    );
  }

  const events = query.data ?? [];
  const dated: Dated[] = [...events]
    .sort((a, b) => (a.starts_at ?? "").localeCompare(b.starts_at ?? ""))
    .map((event) => ({ event, days: eventDays(event) }))
    .filter(({ days }) => days.length > 0);
  const byDay = new Map<number, StaffEvent[]>();
  for (const { event, days } of dated) {
    for (const day of days) byDay.set(day, [...(byDay.get(day) ?? []), event]);
  }
  const days = daysOf(month, calendar);
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const other: CalendarSystem = calendar === "ec" ? "gc" : "ec";
  // Weeks start on Monday, and are filled out with the days around the month.
  const blanks = (weekdayOfJDN(first) + 6) % 7;
  const gridStart = first - blanks;
  const weeks = Array.from({ length: Math.ceil((blanks + days.length) / 7) }, (_, w) => Array.from({ length: 7 }, (_, column) => gridStart + w * 7 + column));
  const inMonth = [...new Map(days.flatMap((d) => byDay.get(d) ?? []).map((e) => [e.id, e])).values()];
  const listed = selected === null ? inMonth : (byDay.get(selected) ?? []);
  // The month's events under the day each first appears in it; a chosen day is one group, named in the heading.
  const groups = new Map<number, StaffEvent[]>();
  for (const event of listed) {
    const day = selected ?? Math.max(eventDays(event)[0]!, first);
    groups.set(day, [...(groups.get(day) ?? []), event]);
  }
  const undated = events.filter((e) => !e.starts_at).length;
  const count = (n: number) => (n === 0 ? "No events" : `${n} ${n === 1 ? "event" : "events"}`);
  const weekday = (day: number) => WEEKDAYS[(weekdayOfJDN(day) + 6) % 7]!;

  function show(next: Month) {
    setMonth(next);
    setSelected(null);
  }

  /** Choosing a day around the month also turns to its month. */
  function choose(day: number) {
    if (day < first || day > last) setMonth(monthOf(day, calendar));
    setSelected(day === selected ? null : day);
  }

  /** When an event is, as its card says it. */
  function when(event: StaffEvent): string {
    const span = eventDays(event);
    const began = span[0]!;
    const ended = span[span.length - 1]!;
    if (selected !== null) {
      if (began !== selected) return `Continues from ${shortDay(began, calendar)}`;
      const local = localMoment(event.starts_at!, event.timezone);
      return `${startTime(event)} · ${ethiopianClockText(local.hour, local.minute)}`;
    }
    if (began === ended) return startTime(event);
    return began < first ? `${shortDay(began, calendar)} to ${shortDay(ended, calendar)}` : `${startTime(event)}, until ${shortDay(ended, calendar)}`;
  }

  return (
    // On wide screens the page is at least the window's height: the shell's top bar, padding and breadcrumb take 161px.
    <div className="flex flex-col gap-4 xl:min-h-[calc(100dvh-161px)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 type-h1 text-text">Events</h1>
        <div className="flex flex-wrap items-center gap-2">
          {viewSwitch}
          {actions}
        </div>
      </div>

      <div className="grid grow grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="flex flex-col px-2.5 sm:px-3">
          <div className="flex grow flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <div className="flex flex-col" aria-live="polite">
                <h2 className="m-0 type-h1 text-text">
                  {title(month, calendar).replace(/ \d+$/, "")} <span className="font-normal text-text-faint">{month.year}</span>
                </h2>
                <span className="type-body-sm text-text-faint">{`${formatJDN(first, other)} to ${formatJDN(last, other)}`}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <IconButton icon={<ChevronLeft />} aria-label="Previous month" onClick={() => show(shift(month, -1, calendar))} />
                <Button
                  variant="secondary"
                  onClick={() => {
                    show(monthOf(today, calendar));
                    setSelected(today);
                  }}
                >
                  Today
                </Button>
                <IconButton icon={<ChevronRight />} aria-label="Next month" onClick={() => show(shift(month, 1, calendar))} />
                <SegmentedControl
                  aria-label="Calendar"
                  options={[
                    { value: "ec", label: "Ethiopian" },
                    { value: "gc", label: "Gregorian" },
                  ]}
                  value={calendar}
                  onValueChange={(value) => {
                    const next = value as CalendarSystem;
                    setCalendar(next);
                    // Stay on the same days: the chosen one, today when it is on screen, else the middle of the month.
                    const anchor = selected ?? (today >= first && today <= last ? today : days[Math.floor(days.length / 2)]!);
                    setMonth(monthOf(anchor, next));
                  }}
                />
              </div>
            </div>

            {query.isPending ? (
              <Skeleton shape="block" height={480} />
            ) : (
              <div key={`${calendar}-${month.year}-${month.month}`} className="flex grow animate-ld-fade flex-col gap-1">
                <div aria-hidden="true" className="grid grid-cols-7 gap-1">
                  {WEEKDAYS.map((d, column) => (
                    <span key={d} className={cn("py-1 text-center type-label", today >= first && today <= last && (weekdayOfJDN(today) + 6) % 7 === column ? "text-accent-text" : "text-text-faint")}>
                      {d.slice(0, 3)}
                    </span>
                  ))}
                </div>
                {weeks.map((week) => {
                  const bars = barsOf(week, dated);
                  return (
                    // Row 1 is the dates, then the rows of events and "+N more"; a day's tile lies behind all of them.
                    <div key={week[0]} className="grid grow grid-cols-7 grid-rows-[48px_auto_auto_auto_1fr] gap-x-1 sm:grid-rows-[34px_auto_auto_auto_1fr]">
                      {week.map((day, column) => {
                        const outside = day < first || day > last;
                        const chosen = day === selected;
                        // The other calendar's month is named where it begins; elsewhere its day number is enough.
                        const named = day === gridStart || day === first || dayNumber(day, other) === 1;
                        return (
                          <button
                            key={day}
                            type="button"
                            aria-pressed={chosen}
                            aria-current={day === today ? "date" : undefined}
                            aria-label={`${formatJDN(day, calendar)}, ${formatJDN(day, other)}: ${count(byDay.get(day)?.length ?? 0).toLowerCase()}`}
                            onClick={() => choose(day)}
                            style={{ gridColumn: column + 1 }}
                            className={cn(
                              "row-span-full flex min-h-[76px] min-w-0 flex-col items-stretch justify-start rounded-sm border py-1 text-left sm:min-h-[92px] sm:rounded-md sm:px-1 xl:min-h-[64px]",
                              outside ? "border-dashed border-border hover:bg-surface-2" : "border-border bg-surface hover:bg-surface-2",
                              day === today && "border-accent/40 bg-accent/10 hover:bg-accent/15",
                              chosen && "border-accent ring-1 ring-inset ring-accent",
                            )}
                          >
                            <span className="flex flex-col items-center gap-0.5 sm:flex-row sm:justify-between sm:gap-1">
                              <span
                                className={cn(
                                  "flex size-6 shrink-0 items-center justify-center rounded-full type-body font-semibold",
                                  day === today ? "bg-accent-fill text-white" : outside || day < today ? "text-text-faint" : "text-text",
                                )}
                              >
                                {dayNumber(day, calendar)}
                              </span>
                              {/* A phone tile has no room for "Nov 10": the month is in the heading above. */}
                              <span className={cn("max-w-full truncate type-body-sm text-text-faint", named && dayNumber(day, other) !== 1 && "max-sm:hidden")}>{named ? shortDay(day, other) : dayNumber(day, other)}</span>
                              {named && dayNumber(day, other) !== 1 && <span className="type-body-sm text-text-faint sm:hidden">{dayNumber(day, other)}</span>}
                            </span>
                          </button>
                        );
                      })}
                      {/* Names where there is room; a line per event on phones, where a tap goes to the day. */}
                      {bars
                        .filter((bar) => bar.lane < LANES)
                        .map(({ event, from, to, lane, starts, ends, long }) => {
                          const off = event.status === "CANCELLED";
                          const over = eventDays(event).at(-1)! < today;
                          return (
                            <button
                              key={event.id}
                              type="button"
                              title={event.name}
                              aria-label={`Open ${event.name}`}
                              onClick={() => onOpen(event.id)}
                              style={{ gridColumn: `${from + 1} / ${to + 2}`, gridRow: lane + 2 }}
                              className={cn(
                                "mb-1 min-w-0 self-start text-left transition-[filter,box-shadow] max-sm:pointer-events-none max-sm:mb-0.5 max-sm:h-1.5 max-sm:overflow-hidden max-sm:p-0",
                                long
                                  ? cn("h-6 px-2 hover:brightness-110", off ? "bg-border text-text-faint" : "bg-gradient-two text-white", starts && "ml-1 rounded-l-full", ends && "mr-1 rounded-r-full")
                                  : cn("mx-1 rounded-sm border border-border bg-surface px-1.5 py-0.5 hover:shadow max-sm:mx-2 max-sm:rounded-full max-sm:border-0", off ? "max-sm:bg-border-strong" : "max-sm:bg-accent"),
                                over && "opacity-70",
                              )}
                            >
                              {long ? (
                                <span className={cn("block truncate type-body-sm font-semibold leading-6 max-sm:hidden", off && "line-through")}>{event.name}</span>
                              ) : (
                                <span className="flex flex-col max-sm:hidden">
                                  <span className={cn("truncate type-body-sm font-semibold", off ? "text-text-faint line-through" : "text-text")}>{event.name}</span>
                                  <span className="flex min-w-0 items-center gap-1">
                                    <span className={cn("size-1.5 shrink-0 rounded-full", off ? "bg-border-strong" : "bg-accent")} />
                                    <span className="truncate type-body-sm text-text-soft">{startTime(event)}</span>
                                  </span>
                                </span>
                              )}
                            </button>
                          );
                        })}
                      {week.map((day, column) => {
                        const more = bars.filter((bar) => bar.lane >= LANES && bar.from <= column && bar.to >= column).length;
                        if (more === 0) return null;
                        return (
                          <span key={`more-${day}`} style={{ gridColumn: column + 1, gridRow: LANES + 2 }} className="pointer-events-none truncate px-2 pb-1 type-body-sm font-semibold text-accent-text max-sm:hidden">
                            +{more} more
                          </span>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
            {undated > 0 && (
              <p className="m-0 px-1 type-body-sm text-text-faint">
                {undated === 1 ? "1 event has no date yet" : `${undated} events have no date yet`}, so it isn&apos;t shown here. Find it in the list.
              </p>
            )}
          </div>
        </Card>

        {/* The list takes the calendar's height and scrolls inside it, so a busy month doesn't stretch the page. */}
        <div className="relative min-w-0">
          <Card className="xl:absolute xl:inset-0 xl:flex xl:flex-col">
            <div className="flex flex-col gap-4 xl:min-h-0 xl:grow">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col" aria-live="polite">
                  <h2 className="m-0 type-h2 text-text">{selected === null ? `Events in ${title(month, calendar).replace(/ \d+$/, "")}` : weekday(selected)}</h2>
                  <span className="type-body-sm text-text-faint">
                    {selected === null ? (query.isPending ? "Loading" : count(inMonth.length)) : `${formatJDN(selected, calendar)} · ${shortDay(selected, other)}`}
                  </span>
                </div>
                {selected !== null && <TextLink onClick={() => setSelected(null)}>Whole month</TextLink>}
              </div>
              {query.isPending ? (
                <>
                  <Skeleton shape="block" height={72} />
                  <Skeleton shape="block" height={72} />
                </>
              ) : listed.length === 0 ? (
                <EmptyState icon={<ScheduleIcon />} title={selected === null ? "No events this month" : "No events on this day"} />
              ) : (
                <div key={selected ?? "month"} className="flex animate-ld-fade flex-col gap-4 xl:min-h-0 xl:grow xl:overflow-y-auto">
                  {[...groups].map(([day, items]) => (
                    <section key={day} className="flex flex-col gap-2">
                      {selected === null && (
                        <h3 className="m-0 flex items-center gap-2">
                          <span className={cn("type-label", day === today ? "text-accent-text" : "text-text-soft")}>
                            {day === today ? "Today" : weekday(day).slice(0, 3)} · {shortDay(day, calendar)}
                          </span>
                          <span aria-hidden="true" className="h-px flex-1 bg-border" />
                          <span className="type-body-sm font-normal text-text-faint">{shortDay(day, other)}</span>
                        </h3>
                      )}
                      <ul className="m-0 flex list-none flex-col gap-2 p-0">
                        {items.map((e) => (
                          <li key={e.id}>
                            <button type="button" onClick={() => onOpen(e.id)} className="flex w-full items-start gap-3 rounded-md border border-border p-3 text-left hover:border-border-strong hover:bg-surface-2">
                              <Thumb event={e} />
                              <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                                <span className="line-clamp-2 break-words type-body font-semibold text-text">{e.name}</span>
                                <Detail icon={<Clock />}>{when(e)}</Detail>
                                <Detail icon={<MapPin />}>{venueName(e.venue_id)}</Detail>
                                <span className="mt-0.5">
                                  <StatusPill kind="event" status={e.display_status} />
                                </span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
