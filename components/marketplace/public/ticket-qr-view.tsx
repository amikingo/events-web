"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { FullscreenModal } from "@/components/ui/fullscreen-modal";
import { Skeleton } from "@/components/ui/skeleton";
import { ticketQrValue } from "@/lib/ticket-link";

/** The ticket's QR as a picture (a data URL), holding the same link as the ticket; null until drawn or while `enabled` is false. */
export function useTicketQrImage(code: string, enabled = true): string | null {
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

/**
 * "Show ticket": the ticket's QR filling the screen, for the door. Only what staff need: the QR as large as the screen
 * allows on white (it holds the same link as the ticket, so it scans the same), the 8-character code to type if it
 * won't scan, and the event and ticket type, small.
 */
export function TicketQrView({ open, onOpenChange, code, eventName, ticketType }: { open: boolean; onOpenChange: (open: boolean) => void; code: string; eventName: string; ticketType: string }) {
  const qr = useTicketQrImage(code, open);

  return (
    <FullscreenModal open={open} onOpenChange={onOpenChange} title="Your ticket" action="Close" onAction={() => onOpenChange(false)}>
      <div className="flex min-h-full flex-col items-center justify-center gap-4 py-4 text-center">
        <div className="w-full max-w-[min(100%,60vh,480px)] rounded-lg bg-white p-3">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- a generated data URL
            <img src={qr} alt={`QR code for ticket ${code}`} className="block aspect-square w-full" />
          ) : (
            <Skeleton className="aspect-square w-full rounded-md" />
          )}
        </div>
        <p className="type-h1 m-0 font-bold tracking-wider text-text">{code}</p>
        <div className="flex flex-col gap-0.5">
          <p className="type-body m-0 font-semibold text-text">{eventName}</p>
          <p className="type-body-sm m-0 text-text-soft">{ticketType}</p>
        </div>
        <p className="type-body-sm m-0 text-text-soft">Turn your screen brightness up if it won&apos;t scan.</p>
      </div>
    </FullscreenModal>
  );
}
