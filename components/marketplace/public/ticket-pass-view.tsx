"use client";

import { MapPin, Ticket } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EventTicket } from "@/components/checkout/event-ticket";
import { useCountdown } from "@/components/marketplace/event-countdown";
import { TicketPass } from "@/components/marketplace/public/ticket-pass";
import { AlertCard } from "@/components/ui/alert-card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton, SkeletonStack } from "@/components/ui/skeleton";
import { ApiError, assetUrl } from "@/lib/api-client";
import { getPublicEvent } from "@/lib/api/public-events";
import { getPublicTicket } from "@/lib/api/public-tickets";
import type { PublicTicket } from "@/lib/api/public-tickets";
import { getPublicVenuePin } from "@/lib/api/venue-locations";
import type { VenuePin } from "@/lib/api/venue-locations";
import { categoryIdFor, coverPatternFor } from "@/lib/marketplace/cover";
import { usePublicTicketLook } from "@/lib/ticket-design-share";
import { useRecheckOnFocus } from "@/lib/use-recheck-on-focus";

/**
 * The page a ticket's QR link opens (`/t/{code}`): that one pass, read only. The event and ticket type, the date and
 * door time, the venue with a map, and the ticket itself with its QR and code to show at the door. Nothing about the
 * buyer, their order, payment or other tickets: if Hana gives a friend one of her three tickets, this is all they see.
 */
export function TicketPassView({ code }: { code: string }) {
  const [state, setState] = useState<{ ticket: PublicTicket } | { missing: true } | { failed: true } | null>(null);
  // From the public event: its uploaded cover and category (for the generated artwork when there's no cover).
  const [cover, setCover] = useState<{ src: string | null; category: string | null }>({ src: null, category: null });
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
          .then((event) => setCover({ src: event.cover ? assetUrl(event.cover.url) : null, category: event.category }))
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
  // The page's countdown clock (shown on the pass).
  const schedule = {
    cancelled: ticket?.event.display_status === "CANCELLED",
    startsAt: ticket?.event.starts_at ?? null,
    endsAt: ticket?.event.ends_at ?? null,
    doorsOpenAt: ticket?.event.doors_open_at ?? null,
  };
  const { shown, now } = useCountdown(schedule, "ticket");
  const cancelled = schedule.cancelled;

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
  const eventKey = `${event.organization.slug}/${event.slug}`;
  const doorsDiffer = Boolean(event.doors_open_at) && event.doors_open_at !== event.starts_at;
  const place = event.venue ? [event.venue.name, event.venue.address, event.venue.city].filter(Boolean).join(", ") : null;
  const mapUrl = pin
    ? `https://www.google.com/maps/search/?api=1&query=${pin.latitude},${pin.longitude}`
    : place
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`
      : null;

  const picture = design.loading ? (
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
        coverUrl={cover.src}
        ticketType={ticket.ticket_type.name}
        guest={null}
        code={ticket.code}
      />
    </div>
  );

  return (
    <TicketPass
      shown={shown}
      now={now}
      cancelled={cancelled}
      code={ticket.code}
      eventName={event.name}
      organizerName={event.organization.name}
      ticketType={ticket.ticket_type.name}
      timeZone={zone}
      startsAt={event.starts_at}
      endsAt={event.ends_at}
      doorsOpenAt={doorsDiffer ? event.doors_open_at : null}
      place={place}
      cover={{ seed: eventKey, pattern: coverPatternFor(eventKey), category: categoryIdFor(cover.category), src: cover.src ?? undefined }}
      look={design.look}
      picture={picture}
      notice={cancelled ? <AlertCard tone="danger" title="This event was cancelled" body="This ticket can't be used. The organizer will tell ticket holders what happens next." /> : null}
      links={
        <>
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
        </>
      }
    />
  );
}
