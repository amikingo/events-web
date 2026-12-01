"use client";

import { ImageIcon, QrCode } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { CountdownGlass, CountdownStatus } from "@/components/marketplace/countdown-glass";
import { EventCover } from "@/components/marketplace/event-cover";
import { TicketQrView, useTicketQrImage } from "@/components/marketplace/public/ticket-qr-view";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FullscreenModal } from "@/components/ui/fullscreen-modal";
import { Skeleton } from "@/components/ui/skeleton";
import type { Countdown } from "@/lib/event-countdown";
import { countdownParts } from "@/lib/event-countdown";
import { formatMomentShort } from "@/lib/ethiopian-datetime";
import type { CoverPattern } from "@/types/marketplace";

export interface TicketPassCover {
  seed: string;
  pattern: CoverPattern;
  category: string;
  /** The organizer's uploaded cover; without it, the event's generated artwork. */
  src?: string;
}

/**
 * The one-ticket page as a single wallet-style pass (chosen 1 December 2026), so the QR is on the first phone screen:
 * - the cover strip: the event's cover (or its generated artwork), darkened so white text reads in light and dark mode,
 *   with the organizer, the event name and the countdown on a frosted panel ("Live now", "Ended" or "Cancelled" after);
 * - a tear line with a notch on each side;
 * - the ticket type, date (Ethiopian first, then Gregorian, 12-hour), door time and venue when set, then the QR on white
 *   and the 8-character code. Tapping the QR, or Full screen, fills the screen with it for the door.
 * Under it: Full screen, Ticket picture (the organizer's designed ticket with Download, Share and Print), and `links`.
 * A cancelled event shows no QR and no buttons for it, only `notice`.
 */
export function TicketPass({
  shown,
  now,
  cancelled,
  code,
  eventName,
  organizerName,
  ticketType,
  timeZone,
  startsAt,
  endsAt,
  doorsOpenAt,
  place,
  cover,
  picture,
  links,
  notice,
}: {
  /** The countdown and the time it was worked out against, from the page's `useCountdown`. */
  shown: Countdown | null;
  now: number;
  cancelled: boolean;
  code: string;
  eventName: string;
  organizerName: string;
  ticketType: string;
  timeZone: string;
  startsAt: string | null;
  endsAt: string | null;
  /** Only when the doors open at another time than the start. */
  doorsOpenAt: string | null;
  place: string | null;
  cover: TicketPassCover;
  /** The organizer's designed ticket picture, shown under Ticket picture. */
  picture: ReactNode;
  /** Open map and See the event. */
  links: ReactNode;
  /** The cancelled notice, or null. */
  notice: ReactNode;
}) {
  const [qrOpen, setQrOpen] = useState(false);
  const [pictureOpen, setPictureOpen] = useState(false);
  const qr = useTicketQrImage(code, !cancelled);
  const counting = shown?.lead != null && shown.target !== null;

  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-col gap-4">
      <Card className="overflow-hidden p-0">
        <div className="relative isolate text-white">
          <div className="absolute inset-0 -z-20" aria-hidden="true">
            <EventCover seed={cover.seed} pattern={cover.pattern} category={cover.category} src={cover.src} muted={shown?.tone === "over"} />
          </div>
          <div className="absolute inset-0 -z-10 bg-paper-ink/70" aria-hidden="true" />
          <div className="flex flex-col gap-4 p-5">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="type-body-sm m-0 text-white/75">{organizerName}</p>
              <h1 className="type-h2 m-0 break-words">{eventName}</h1>
            </div>
            {shown &&
              (counting ? (
                <CountdownGlass compact caption={shown.lead} parts={countdownParts(shown.target! - now, { alwaysDays: true })} label={shown.text} />
              ) : (
                <CountdownStatus shown={shown} endsAt={endsAt} timeZone={timeZone} />
              ))}
          </div>
        </div>

        {/* The tear line, with a notch cut out on each side. */}
        <div className="relative" aria-hidden="true">
          <span className="absolute -left-3 -top-3 size-6 rounded-full bg-bg" />
          <span className="absolute -right-3 -top-3 size-6 rounded-full bg-bg" />
          <div className="mx-5 border-t-2 border-dashed border-border" />
        </div>

        <div className="flex flex-col items-center gap-3 p-5 text-center">
          <div className="flex flex-col gap-0.5">
            <p className="type-h3 m-0 text-accent-text">{ticketType}</p>
            <p className="type-body-sm m-0 text-text-soft">{startsAt ? formatMomentShort(startsAt, timeZone) : "Date to be announced"}</p>
            {doorsOpenAt && <p className="type-body-sm m-0 text-text-soft">Doors open {formatMomentShort(doorsOpenAt, timeZone)}</p>}
            {place && <p className="type-body-sm m-0 text-text-soft">{place}</p>}
          </div>
          {!cancelled && (
            <>
              <button type="button" onClick={() => setQrOpen(true)} className="w-full max-w-[240px] cursor-zoom-in rounded-md bg-white p-2" aria-label="Show the QR full screen">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a generated data URL
                  <img src={qr} alt={`QR code for ticket ${code}`} className="block aspect-square w-full" />
                ) : (
                  <Skeleton className="aspect-square w-full rounded-md" />
                )}
              </button>
              <p className="type-h2 m-0 font-bold tracking-[0.2em] text-text">{code}</p>
              <p className="type-body-sm m-0 text-text-soft">One entry per ticket. Anyone with this link or the code can use it.</p>
            </>
          )}
        </div>
      </Card>

      {notice}
      <div className="flex flex-wrap justify-center gap-2">
        {!cancelled && (
          <>
            <Button onClick={() => setQrOpen(true)}>
              <QrCode className="size-4" />
              Full screen
            </Button>
            <Button variant="secondary" onClick={() => setPictureOpen(true)}>
              <ImageIcon className="size-4" />
              Ticket picture
            </Button>
          </>
        )}
        {links}
      </div>

      <TicketQrView open={qrOpen} onOpenChange={setQrOpen} code={code} eventName={eventName} ticketType={ticketType} />
      <FullscreenModal open={pictureOpen} onOpenChange={setPictureOpen} title="Ticket picture" action="Close" onAction={() => setPictureOpen(false)}>
        <div className="py-2">{picture}</div>
      </FullscreenModal>
    </div>
  );
}
