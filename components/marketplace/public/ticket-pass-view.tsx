"use client";

import { CalendarDays, DoorOpen, MapPin, Ticket } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EventTicket } from "@/components/checkout/event-ticket";
import { EventCountdown } from "@/components/marketplace/event-countdown";
import { AlertCard } from "@/components/ui/alert-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton, SkeletonStack } from "@/components/ui/skeleton";
import { ApiError, assetUrl } from "@/lib/api-client";
import { getPublicEvent } from "@/lib/api/public-events";
import { getPublicTicket } from "@/lib/api/public-tickets";
import type { PublicTicket } from "@/lib/api/public-tickets";
import { getPublicVenuePin } from "@/lib/api/venue-locations";
import type { VenuePin } from "@/lib/api/venue-locations";
import { formatMomentFull, formatMomentShort } from "@/lib/ethiopian-datetime";
import { usePublicTicketLook } from "@/lib/ticket-design-share";
import { useRecheckOnFocus } from "@/lib/use-recheck-on-focus";

/** A line of the pass details: an icon and its text. */
function Line({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="type-body m-0 flex items-start gap-2 text-text">
      <span className="mt-0.5 flex-none text-text-soft [&_svg]:size-4">{icon}</span>
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/**
 * The page a ticket's QR link opens (`/t/{code}`): that one pass, read only. The event and ticket type, the date and
 * door time, the venue with a map, and the ticket itself with its QR and code to show at the door. Nothing about the
 * buyer, their order, payment or other tickets: if Hana gives a friend one of her three tickets, this is all they see.
 */
export function TicketPassView({ code }: { code: string }) {
  const [state, setState] = useState<{ ticket: PublicTicket } | { missing: true } | { failed: true } | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [pin, setPin] = useState<VenuePin | null>(null);

  // Coming back to the tab rechecks the schedule (a reschedule or cancellation), silently: on failure the pass stays.
  const [recheck, setRecheck] = useState(0);
  useRecheckOnFocus(() => setRecheck((n) => n + 1));
  useEffect(() => {
    if (recheck === 0) return;
    const controller = new AbortController();
    getPublicTicket(code, controller.signal)
      .then((ticket) => setState({ ticket }))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) setState({ missing: true });
      });
    return () => controller.abort();
  }, [code, recheck]);

  useEffect(() => {
    const controller = new AbortController();
    getPublicTicket(code, controller.signal)
      .then((ticket) => {
        setState({ ticket });
        const { organization, slug } = ticket.event;
        // The cover and the map pin are extras: the pass shows without them.
        getPublicEvent(organization.slug, slug, controller.signal)
          .then((event) => setCover(event.cover ? assetUrl(event.cover.url) : null))
          .catch(() => undefined);
        getPublicVenuePin(organization.slug, slug, controller.signal)
          .then(setPin)
          .catch(() => undefined);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState(error instanceof ApiError && (error.status === 404 || error.status === 400) ? { missing: true } : { failed: true });
      });
    return () => controller.abort();
  }, [code]);

  const ticket = state && "ticket" in state ? state.ticket : null;
  const design = usePublicTicketLook(ticket?.event.organization.slug ?? null, ticket?.event.slug ?? null);

  if (state === null) {
    return (
      <SkeletonStack>
        <Skeleton shape="title" />
        <Skeleton shape="block" height={160} />
        <Skeleton shape="block" height={420} />
      </SkeletonStack>
    );
  }
  if ("missing" in state) {
    return <EmptyState size="lg" icon={<Ticket />} title="This ticket isn't available" description="Check the code, or ask the person who gave it to you. A returned or cancelled ticket shows nothing here." />;
  }
  if ("failed" in state || !ticket) {
    return <EmptyState size="lg" tone="danger" icon={<Ticket />} title="We couldn't load this ticket" description="Check your connection and open the link again." />;
  }

  const { event } = ticket;
  const zone = event.timezone;
  const doorsDiffer = event.doors_open_at && event.doors_open_at !== event.starts_at;
  const place = event.venue ? [event.venue.name, event.venue.address, event.venue.city].filter(Boolean).join(", ") : null;
  const mapUrl = pin
    ? `https://www.google.com/maps/search/?api=1&query=${pin.latitude},${pin.longitude}`
    : place
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`
      : null;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <p className="type-body-sm m-0 text-text-soft">{event.organization.name}</p>
            <h1 className="type-h1 m-0 text-text">{event.name}</h1>
            <p className="type-h3 m-0 text-accent">{ticket.ticket_type.name}</p>
          </div>
          {event.display_status === "CANCELLED" && <AlertCard tone="danger" title="This event was cancelled" body="This ticket can't be used. The organizer will tell ticket holders what happens next." />}
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <EventCountdown
              view="ticket"
              className="type-body"
              panelClassName="pb-2"
              schedule={{ cancelled: event.display_status === "CANCELLED", startsAt: event.starts_at, endsAt: event.ends_at, doorsOpenAt: event.doors_open_at }}
            />
            <Line icon={<CalendarDays />}>{event.starts_at ? formatMomentFull(event.starts_at, zone) : "Date to be announced"}</Line>
            {doorsDiffer && <Line icon={<DoorOpen />}>Doors open {formatMomentShort(event.doors_open_at!, zone)}</Line>}
            {place && <Line icon={<MapPin />}>{place}</Line>}
          </div>
          <div className="flex flex-wrap gap-2">
            {mapUrl && (
              <Button asChild variant="secondary">
                <a href={mapUrl} target="_blank" rel="noopener noreferrer">
                  <MapPin className="size-4" />
                  Open map
                </a>
              </Button>
            )}
            <Button asChild variant="secondary">
              <Link href={`/events/${event.organization.slug}/${event.slug}`}>See the event</Link>
            </Button>
          </div>
        </div>
      </Card>

      {event.display_status !== "CANCELLED" && (
        <section aria-labelledby="pass" className="flex flex-col gap-3">
          <h2 id="pass" className="type-h2 m-0 text-center text-text">
            Show this at the door
          </h2>
          {design.loading ? (
            <Skeleton className="mx-auto h-[420px] w-full max-w-[420px] rounded-md" />
          ) : (
            <div className="mx-auto w-full">
              <EventTicket
                look={design.look ?? undefined}
                eventName={event.name}
                eventSlug={event.slug}
                organizerName={event.organization.name}
                startsAt={event.starts_at}
                timeZone={zone}
                venue={event.venue ? [event.venue.name, event.venue.city].filter(Boolean).join(", ") : null}
                coverUrl={cover}
                ticketType={ticket.ticket_type.name}
                guest={null}
                code={ticket.code}
              />
            </div>
          )}
          <p className="type-body-sm m-0 text-center text-text-soft">One entry per ticket. Anyone with this link or the code can use it, so share it with care.</p>
        </section>
      )}
    </div>
  );
}
