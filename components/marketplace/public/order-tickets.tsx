"use client";

import { EventTicket } from "@/components/checkout/event-ticket";
import { TicketDesignPicker } from "@/components/checkout/ticket-design";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import type { PublicOrder } from "@/lib/api/orders";
import { formatPrice, isFreePrice } from "@/lib/price";
import { usePublicTicketLook } from "@/lib/ticket-design-share";

const holderName = (h: { first_name: string; last_name: string | null } | null) => (h ? [h.first_name, h.last_name].filter(Boolean).join(" ") : null);

interface OrderTicketsProps {
  organization: { name: string; slug: string };
  event: { name: string; slug: string; timezone: string };
  /** The event's current start. */
  startsAt: string | null;
  venue: string | null;
  /** A full address of the event's cover image. */
  coverUrl: string | null;
  tickets: PublicOrder["tickets"];
}

/**
 * An order's tickets, on its order page and its receipt: each one drawn as a ticket (cover, details, QR), in the
 * organizer's saved design when there is one. A ticket that was cancelled or returned has no QR.
 */
export function OrderTickets({ organization, event, startsAt, venue, coverUrl, tickets }: OrderTicketsProps) {
  // The organizer's ticket design, when they saved one: then it's the only one.
  const design = usePublicTicketLook(organization.slug, event.slug);
  const usable = tickets.some((t) => t.code && t.status === "CONFIRMED");

  return (
    <>
      {!design.loading && !design.look && usable && <TicketDesignPicker className="mx-auto w-full max-w-[420px]" />}
      <ul className="m-0 flex list-none flex-col gap-8 p-0" aria-label="Your tickets">
        {tickets.map((t, i) => (
          <li key={`${t.code ?? "pending"}-${i}`} className="mx-auto w-full">
            {t.code && t.status === "CONFIRMED" && design.loading ? (
              <Skeleton className="mx-auto h-[420px] w-full max-w-[420px] rounded-md" />
            ) : t.code && t.status === "CONFIRMED" ? (
              <EventTicket
                look={design.look ?? undefined}
                eventName={event.name}
                eventSlug={event.slug}
                organizerName={organization.name}
                startsAt={startsAt}
                timeZone={event.timezone}
                venue={venue}
                coverUrl={coverUrl}
                ticketType={isFreePrice(t.price.amount) || design.look?.showPrice === false ? t.ticket_type.name : `${t.ticket_type.name} · ${formatPrice(t.price.amount, t.price.currency)}`}
                guest={holderName(t.holder)}
                code={t.code}
                position={tickets.length > 1 ? `Ticket ${i + 1} of ${tickets.length}` : undefined}
              />
            ) : (
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    {t.holder && <span className="type-body truncate font-semibold text-text">{holderName(t.holder)}</span>}
                    <span className="type-body-sm text-text-soft">{t.ticket_type.name} · can&apos;t be used</span>
                  </div>
                  <StatusPill kind="registration" status={t.status} />
                </div>
              </Card>
            )}
          </li>
        ))}
      </ul>
      {usable && <p className="m-0 text-center type-body-sm text-text-soft">Download a ticket to show it without a connection.</p>}
    </>
  );
}
