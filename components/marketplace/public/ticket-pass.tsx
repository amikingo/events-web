"use client";

import { QrCode } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { CountdownGlass, CountdownStatus } from "@/components/marketplace/countdown-glass";
import { EventCover } from "@/components/marketplace/event-cover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FullscreenModal } from "@/components/ui/fullscreen-modal";
import { Skeleton } from "@/components/ui/skeleton";
import type { Countdown } from "@/lib/event-countdown";
import { countdownParts } from "@/lib/event-countdown";
import { formatMomentShort } from "@/lib/ethiopian-datetime";
import { ticketQrValue } from "@/lib/ticket-link";
import type { TicketLook } from "@/lib/ticket-look";
import type { CoverPattern } from "@/types/marketplace";

/** The ticket's QR as a picture (a data URL), holding the same link as the ticket; null until drawn or while `enabled` is false. */
function useTicketQrImage(code: string, enabled: boolean): string | null {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    QRCode.toDataURL(ticketQrValue(code), { width: 720, margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } })
      .then((url) => {
        if (alive) setQr(url);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [enabled, code]);
  return qr;
}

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
 *   and the 8-character code.
 * Under it: Full screen and `links`. Full screen (or tapping the QR) opens the organizer's designed ticket picture
 * (`picture`, with Download, Share and Print) filling the screen. A cancelled event shows no QR and no full screen, only
 * `notice`.
 *
 * The organizer's ticket design (`look`) carries over: its background picture replaces the cover, its logo sits in the
 * cover strip's corner, its colour paints the top strip and the tear line, and its note shows under the code. The colour
 * stays off the text, since any colour can't be read on both light and dark mode. Without a design: the cover and the
 * site's accent.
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
  look,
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
  /** The organizer's ticket design, if they saved one. */
  look?: TicketLook | null;
  /** The organizer's designed ticket picture, shown by Full screen. */
  picture: ReactNode;
  /** Open map and See the event. */
  links: ReactNode;
  /** The cancelled notice, or null. */
  notice: ReactNode;
}) {
  const [fullOpen, setFullOpen] = useState(false);
  const qr = useTicketQrImage(code, !cancelled);
  const counting = shown?.lead != null && shown.target !== null;
  // A ready-made colour is a token name ("--color-accent-fill"); a picked one is "#rrggbb".
  const brand = look?.color ? (look.color.startsWith("--") ? `var(${look.color})` : look.color) : "var(--color-accent)";
  const background = look?.background ?? cover.src;
  const shownPlace = look?.showVenue === false ? null : place;
  const note = look?.note?.trim();

  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-col gap-4">
      <Card className="overflow-hidden p-0">
        {/* The design's colour, as a strip along the top. */}
        <div className="h-1.5" style={{ background: brand }} aria-hidden="true" />
        <div className="relative isolate text-white">
          <div className="absolute inset-0 -z-20" aria-hidden="true">
            <EventCover seed={cover.seed} pattern={cover.pattern} category={cover.category} src={background ?? undefined} muted={shown?.tone === "over"} />
          </div>
          <div className="absolute inset-0 -z-10 bg-paper-ink/70" aria-hidden="true" />
          <div className="flex flex-col gap-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="type-body-sm m-0 text-white/75">{organizerName}</p>
                <h1 className="type-h2 m-0 break-words">{eventName}</h1>
              </div>
              {look?.logo && (
                // The organizer's logo on a white plate, so a dark or transparent logo still shows.
                <span className="flex-none rounded-md bg-white p-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a small data URL saved with the design */}
                  <img src={look.logo} alt={`${organizerName} logo`} className="block h-8 w-auto max-w-[96px] object-contain" />
                </span>
              )}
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
          <div className="mx-5 border-t-2 border-dashed" style={{ borderColor: brand }} />
        </div>

        <div className="flex flex-col items-center gap-3 p-5 text-center">
          <div className="flex flex-col gap-0.5">
            <p className="type-h3 m-0 text-accent-text">{ticketType}</p>
            <p className="type-body-sm m-0 text-text-soft">{startsAt ? formatMomentShort(startsAt, timeZone) : "Date to be announced"}</p>
            {doorsOpenAt && <p className="type-body-sm m-0 text-text-soft">Doors open {formatMomentShort(doorsOpenAt, timeZone)}</p>}
            {shownPlace && <p className="type-body-sm m-0 text-text-soft">{shownPlace}</p>}
          </div>
          {!cancelled && (
            <>
              <button type="button" onClick={() => setFullOpen(true)} className="w-full max-w-[240px] cursor-zoom-in rounded-md bg-white p-2" aria-label="Show the ticket full screen">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a generated data URL
                  <img src={qr} alt={`QR code for ticket ${code}`} className="block aspect-square w-full" />
                ) : (
                  <Skeleton className="aspect-square w-full rounded-md" />
                )}
              </button>
              <p className="type-h2 m-0 font-bold tracking-[0.2em] text-text">{code}</p>
              {note && <p className="type-body m-0 font-semibold text-text">{note}</p>}
              <p className="type-body-sm m-0 text-text-soft">One entry per ticket. Anyone with this link or the code can use it.</p>
            </>
          )}
        </div>
      </Card>

      {notice}
      <div className="flex flex-wrap justify-center gap-2">
        {!cancelled && (
          <Button onClick={() => setFullOpen(true)}>
            <QrCode className="size-4" />
            Full screen
          </Button>
        )}
        {links}
      </div>

      {/* Full screen: the organizer's designed ticket, to show at the door, save, share or print. */}
      <FullscreenModal open={fullOpen} onOpenChange={setFullOpen} title="Your ticket" action="Close" onAction={() => setFullOpen(false)}>
        <div className="mx-auto flex w-full max-w-[920px] flex-col gap-3 py-2">
          {picture}
          <p className="type-body-sm m-0 text-center text-text-soft">Turn your screen brightness up if it won&apos;t scan.</p>
        </div>
      </FullscreenModal>
    </div>
  );
}
