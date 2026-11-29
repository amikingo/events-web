"use client";

import { ArrowLeft, Printer } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AlertCard } from "@/components/ui/alert-card";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { InputAddon, InputGroup } from "@/components/ui/input";
import { Note } from "@/components/ui/note";
import { ProgressBar } from "@/components/ui/progress-bar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { SelectCard } from "@/components/ui/select-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import { formatMomentFull, formatMomentShort } from "@/lib/ethiopian-datetime";
import { formatNumber } from "@/lib/format";
import { formatPrice, isFreePrice } from "@/lib/price";
import {
  PAPERS,
  PRESETS,
  RECEIPT_ROLLS,
  STUB_PX_PER_MM,
  fitInside,
  layout,
  legibility,
  presetSettings,
  printSheet,
  ticketSizeProblem,
} from "@/lib/print-sheet";
import type { Appearance, PaperChoice, PictureMeasures, PlacedTicket, PresetId, PrintSettings } from "@/lib/print-sheet";
import { TICKET_DESIGNS, renderStubTicket, renderTicketPicture } from "@/lib/ticket-image";
import type { DrawnTicket, StandardDesign, TicketDesign, TicketImageData } from "@/lib/ticket-image";
import type { TicketLook } from "@/lib/ticket-look";

/** One ticket to put on paper: always its own issued code, and the price stored on it (a batch's face value). */
export interface PrintableTicket {
  code: string;
  ticketTypeName: string;
  price: { amount: string; currency: string };
  /** The holder's name, when the ticket has one (registered guests). Printed tickets have none. */
  guest: string | null;
}

export interface PrintEvent {
  name: string;
  organizerName: string;
  startsAt: string | null;
  timeZone: string;
  venue: string | null;
  /** A full address of the event's cover picture. */
  coverUrl: string | null;
}

interface PrintTicketsProps {
  title: string;
  subtitle: string;
  event: PrintEvent;
  tickets: PrintableTicket[];
  /** The event's saved design; null means the standard designs (the one chosen in the switch). */
  look: TicketLook | null;
  onBack: () => void;
  backLabel: string;
  /** A note above the settings (for a reprint: which tickets are left out). */
  notice?: string | null;
  /** A control under the note (a reprint's "include used and returned tickets"). */
  extra?: ReactNode;
}

/** The design picker's value for the compact stub (not `stub`, which is a ready-made design). */
const COMPACT = "compact";

/** Tickets drawn and printed in one go at most: a bigger batch prints in parts, so the browser keeps up. */
const PART_SIZE = 100;
/** Pixels in a millimetre on screen (96 dpi), for the preview. */
const PX_PER_MM = 96 / 25.4;

const numberOr = (value: string, fallback: number) => {
  const n = Number(value.replace(",", "."));
  return Number.isFinite(n) && value.trim() !== "" ? n : fallback;
};

/**
 * The print screen: how the tickets look on paper this time (a preset, or Custom: the look, the finished size, the
 * paper and the arrangement), a preview with the real measures, then the browser's print dialog (or Save as PDF).
 * Every format uses the tickets' own codes and stored prices, and the event's choices for showing the name, venue
 * and price. Printing only reads: it never takes a place.
 */
export function PrintTickets({ title, subtitle, event, tickets, look, onBack, backLabel, notice, extra }: PrintTicketsProps) {
  // The design for this print run only: the event's saved design, or any ready-made one (the compact stub is the
  // other look, in `settings.appearance`). It starts at the event's design, or Poster without one, in every browser.
  const [artworkChoice, setArtworkChoice] = useState<"event" | StandardDesign>(look ? "event" : "poster");
  const design: TicketDesign = artworkChoice === "event" ? (look?.design ?? "poster") : artworkChoice;
  // The price on the tickets: the event's ticket design decides first (hidden there means hidden here); staff may
  // still leave it off for this print.
  const designShowsPrice = look?.showPrice !== false;
  const [showPrice, setShowPrice] = useState(designShowsPrice);
  const priced = tickets.some((t) => !isFreePrice(t.price.amount));
  const when = event.startsAt ? formatMomentFull(event.startsAt, event.timeZone) : "Date to be announced";
  const whenShort = event.startsAt ? formatMomentShort(event.startsAt, event.timeZone) : "Date to be announced";

  /** What every format draws for one ticket, following the event's name, venue and price choices. */
  const dataFor = useMemo(
    () =>
      async (ticket: PrintableTicket): Promise<TicketImageData> => ({
        eventName: event.name,
        organizerName: event.organizerName,
        when,
        whenShort,
        venue: look && !look.showVenue ? null : event.venue,
        guest: look && !look.showGuest ? null : ticket.guest,
        ticketType: isFreePrice(ticket.price.amount) || !designShowsPrice || !showPrice ? ticket.ticketTypeName : `${ticket.ticketTypeName} · ${formatPrice(ticket.price.amount, ticket.price.currency)}`,
        code: ticket.code,
        coverUrl: look?.background ?? event.coverUrl,
        // Large, with a quiet margin, black on white: what the gate scanners read best.
        qr: await QRCode.toDataURL(ticket.code, { width: 480, margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }),
        color: look?.color,
        logo: look?.logo,
        note: look?.note,
        // The organizer's own artwork belongs to the event's design only; the ready-made ones draw their own.
        artwork: design === "custom" ? look?.artwork : null,
        photo: look?.background,
      }),
    [event.name, event.organizerName, event.venue, event.coverUrl, when, whenShort, look, designShowsPrice, showPrice, design],
  );

  const draw = useMemo(
    () =>
      async (ticket: PrintableTicket, settings: PrintSettings): Promise<DrawnTicket> => {
        const data = await dataFor(ticket);
        if (settings.appearance === "stub") {
          return renderStubTicket(
            data,
            { width: Math.round(settings.ticket.width * STUB_PX_PER_MM), height: Math.round(settings.ticket.height * STUB_PX_PER_MM) },
            { monochrome: settings.monochrome },
          );
        }
        return renderTicketPicture(data, design);
      },
    [dataFor, design],
  );

  // The design's own measures (size and QR), read once from the first ticket: the presets and checks use them.
  const [artwork, setArtwork] = useState<PictureMeasures | null>(null);
  const first = tickets[0];
  useEffect(() => {
    if (!first) return;
    let cancelled = false;
    void draw(first, { ...presetSettings("pocket", { width: 1, height: 1, qrSide: 1 }), appearance: "artwork" }).then((d) => {
      if (!cancelled) setArtwork({ width: d.width, height: d.height, qrSide: d.qrSide });
    });
    return () => {
      cancelled = true;
    };
  }, [first, draw]);

  const [preset, setPreset] = useState<PresetId>("artwork-a4");
  const [settings, setSettings] = useState<PrintSettings | null>(null);
  // Custom's text boxes, so a half-typed number doesn't jump around.
  const [sizeText, setSizeText] = useState({ width: "", height: "", paperWidth: "", paperHeight: "", margin: "" });
  // A preset follows the design's measures (also when they arrive or change); Custom keeps what staff typed. Adjusted
  // while rendering, when the measures change (choosing a preset sets its own settings).
  const [measuredFor, setMeasuredFor] = useState<PictureMeasures | null>(null);
  if (artwork && artwork !== measuredFor) {
    setMeasuredFor(artwork);
    if (preset !== "custom") {
      const next = presetSettings(preset, artwork);
      setSettings(next);
      setSizeText(textOf(next));
    } else if (settings?.appearance === "artwork") {
      // Another design in Custom: keep the chosen width; the height follows the new design's proportions.
      const height = Math.round(((settings.ticket.width * artwork.height) / artwork.width) * 10) / 10;
      setSettings({ ...settings, ticket: { width: settings.ticket.width, height } });
      setSizeText((t) => ({ ...t, height: String(height) }));
    }
  }

  function choosePreset(next: PresetId) {
    setPreset(next);
    if (next === "custom" || !artwork) return;
    const chosen = presetSettings(next, artwork);
    setSettings(chosen);
    setSizeText(textOf(chosen));
  }

  function change(patch: Partial<PrintSettings>) {
    setPreset("custom");
    setSettings((s) => (s ? { ...s, ...patch } : s));
  }

  /**
   * The design picker: the event's design, a ready-made one, or the compact stub. The compact stub's value is
   * `compact`: `stub` is one of the ready-made designs.
   */
  function chooseDesign(value: string) {
    if (value === COMPACT) {
      if (settings?.appearance !== "stub") changeAppearance("stub");
      return;
    }
    setArtworkChoice(value as "event" | StandardDesign);
    // From the stub back to a design: keep the width; the height follows once the design is measured.
    if (settings?.appearance === "stub") changeAppearance("artwork");
  }

  const savedLabel = look ? (look.design === "custom" ? "own artwork" : (TICKET_DESIGNS.find((d) => d.value === look.design)?.label ?? "Poster")) : null;
  const designOptions = [
    ...(look ? [{ value: "event", label: `This event's design (${savedLabel})` }] : []),
    ...TICKET_DESIGNS.map((d) => ({ value: d.value, label: `Ready-made: ${d.label}` })),
    { value: COMPACT, label: "Compact stub" },
  ];

  /** The look changes: keep the width, and give the artwork its own proportions back. */
  function changeAppearance(next: Appearance) {
    if (!settings || !artwork) return;
    const height = next === "artwork" ? Math.round(((settings.ticket.width * artwork.height) / artwork.width) * 10) / 10 : settings.ticket.height;
    change({ appearance: next, ticket: { width: settings.ticket.width, height } });
    setSizeText((t) => ({ ...t, height: String(height) }));
  }

  // Which tickets this run prints (1-based, inclusive).
  const [range, setRange] = useState({ from: "1", to: String(tickets.length) });
  const from = Math.min(Math.max(1, Math.floor(numberOr(range.from, 1))), Math.max(1, tickets.length));
  const to = Math.min(Math.max(from, Math.floor(numberOr(range.to, tickets.length))), tickets.length);
  const chosen = tickets.slice(from - 1, to);
  const parts = Math.max(1, Math.ceil(chosen.length / PART_SIZE));

  const sheet = settings ? layout(settings, chosen.length) : null;
  const sizeProblem = settings ? ticketSizeProblem(settings.ticket) : null;
  const paperProblem =
    settings && settings.paper === "custom" && ticketSizeProblem(settings.customPaper) ? "Enter a paper width and height from 25 to 600 mm." : null;

  // The preview: the first page's tickets, drawn with this run's settings.
  const [preview, setPreview] = useState<{ key: string; drawn: (DrawnTicket & { url: string })[] } | null>(null);
  const previewKey = settings ? JSON.stringify([settings, from, design, look?.color, look?.showGuest, designShowsPrice && showPrice, look?.showVenue]) : "";
  const perPreview = sheet && sheet.perPage > 0 ? Math.min(sheet.perPage, chosen.length, 12) : 0;
  useEffect(() => {
    if (!settings || !perPreview || sizeProblem) return;
    let cancelled = false;
    const made: (DrawnTicket & { url: string })[] = [];
    void (async () => {
      for (const ticket of chosen.slice(0, perPreview)) {
        const d = await draw(ticket, settings);
        if (cancelled) return;
        made.push({ ...d, url: URL.createObjectURL(d.blob) });
      }
      if (!cancelled) setPreview({ key: previewKey, drawn: made });
    })().catch(() => !cancelled && toast.error("Couldn't draw the preview", { body: "Try another look or size." }));
    return () => {
      cancelled = true;
      made.forEach((d) => URL.revokeObjectURL(d.url));
    };
    // `chosen` follows `from`, which is in the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, perPreview, sizeProblem, draw]);

  // Only the preview drawn with the current settings counts (an older one may have another size or look).
  const current = preview?.key === previewKey ? preview.drawn : null;
  const measures: PictureMeasures | null = current?.[0] ?? null;
  const check = settings && measures ? legibility(settings, measures) : null;
  // One message per problem: a size being typed is said once (not again as "doesn't fit").
  const blocking = [sizeProblem ?? paperProblem ?? sheet?.problem ?? null, ...(check?.blocking ?? [])].filter((m): m is string => Boolean(m));

  // Printing, part by part.
  const [printing, setPrinting] = useState<{ part: number; done: number; total: number } | null>(null);
  async function print(part: number) {
    if (!settings || !check || blocking.length > 0) return;
    const slice = chosen.slice(part * PART_SIZE, (part + 1) * PART_SIZE);
    const placed: PlacedTicket[] = [];
    setPrinting({ part, done: 0, total: slice.length });
    try {
      for (const ticket of slice) {
        const d = await draw(ticket, settings);
        placed.push({ url: URL.createObjectURL(d.blob), width: d.width, height: d.height });
        setPrinting({ part, done: placed.length, total: slice.length });
      }
      await printSheet(settings, placed);
    } catch (error) {
      toast.error("Couldn't prepare the tickets for printing", { body: error instanceof Error ? error.message : "Try again." });
    } finally {
      // The print dialog has read the pictures by the time it closes; release them a little later.
      window.setTimeout(() => placed.forEach((p) => URL.revokeObjectURL(p.url)), 60_000);
      setPrinting(null);
    }
  }

  const ready = settings && sheet && artwork;
  const paperLabel = settings ? (settings.paper === "ticket" ? "Ticket-sized pages" : (PAPERS.find((p) => p.value === settings.paper)?.label ?? "")) : "";

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="type-h1 m-0 text-text">{title}</h1>
          <p className="type-body m-0 text-text-soft">{subtitle}</p>
        </div>
        <Button variant="secondary" onClick={onBack}>
          <ArrowLeft className="size-4" />
          {backLabel}
        </Button>
      </div>

      {notice && <Note>{notice}</Note>}
      {extra}

      {tickets.length === 0 ? (
        <Card>
          <p className="type-body m-0 text-text-soft">There are no tickets to print.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-8">
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-3">
              <h2 className="type-h3 m-0 px-1 text-text">How to print</h2>
              <div className="flex flex-col gap-2">
                {PRESETS.map((p) => (
                  <SelectCard key={p.value} title={p.label} subtitle={p.description} selected={preset === p.value} onClick={() => choosePreset(p.value)} />
                ))}
              </div>
              {(preset === "receipt-80" || preset === "receipt-58") && (
                <Note>
                  In the print dialog, choose the thermal printer, set its paper to the {RECEIPT_ROLLS[preset].roll} mm roll (or a custom size of{" "}
                  {RECEIPT_ROLLS[preset].printable} × {RECEIPT_ROLLS[preset].length} mm), and turn on cutting after each page in the printer&apos;s options. Try
                  one ticket first.
                </Note>
              )}
            </section>

            {ready && (
              <section className="flex flex-col gap-3">
                <h2 className="type-h3 m-0 px-1 text-text">Settings</h2>
                <Card>
                  <div className="flex flex-col gap-4">
                    <Field
                      label="Design"
                      htmlFor="pt-design"
                      hint="For this print only. Buyers' tickets keep the event's design. The event's colour, logo and note are used where the design has room for them."
                    >
                      <Select id="pt-design" value={settings.appearance === "stub" ? COMPACT : artworkChoice} onValueChange={chooseDesign} options={designOptions} />
                    </Field>
                    {priced && (
                      <Field
                        label="Price"
                        hint={
                          designShowsPrice
                            ? "Each ticket's own price (a batch's face value). Turn it off to print tickets without a price."
                            : "Hidden by the event's ticket design. Change it under Ticket design to show prices."
                        }
                      >
                        <Switch checked={designShowsPrice && showPrice} disabled={!designShowsPrice} onCheckedChange={setShowPrice} label="Show the price on the tickets" />
                      </Field>
                    )}
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Ticket width" htmlFor="pt-width" hint="After cutting.">
                        <InputGroup
                          id="pt-width"
                          inputMode="decimal"
                          value={sizeText.width}
                          suffix={<InputAddon variant="suffix">mm</InputAddon>}
                          onChange={(e) => {
                            const text = e.target.value.replace(/[^\d.,]/g, "");
                            const width = numberOr(text, settings.ticket.width);
                            // The artwork keeps its proportions: the height follows the width.
                            const height = settings.appearance === "artwork" ? Math.round(((width * artwork.height) / artwork.width) * 10) / 10 : settings.ticket.height;
                            setSizeText((t) => ({ ...t, width: text, height: settings.appearance === "artwork" ? String(height) : t.height }));
                            change({ ticket: { width, height } });
                          }}
                        />
                      </Field>
                      <Field label="Ticket height" htmlFor="pt-height" hint={settings.appearance === "artwork" ? "Follows the artwork." : "After cutting."}>
                        <InputGroup
                          id="pt-height"
                          inputMode="decimal"
                          value={sizeText.height}
                          suffix={<InputAddon variant="suffix">mm</InputAddon>}
                          onChange={(e) => {
                            const text = e.target.value.replace(/[^\d.,]/g, "");
                            const height = numberOr(text, settings.ticket.height);
                            const width = settings.appearance === "artwork" ? Math.round(((height * artwork.width) / artwork.height) * 10) / 10 : settings.ticket.width;
                            setSizeText((t) => ({ ...t, height: text, width: settings.appearance === "artwork" ? String(width) : t.width }));
                            change({ ticket: { width, height } });
                          }}
                        />
                      </Field>
                    </div>
                    <Field label="Paper" htmlFor="pt-paper">
                      <Select
                        id="pt-paper"
                        value={settings.paper}
                        onValueChange={(v) => change({ paper: v as PaperChoice, arrangement: v === "ticket" ? "one" : settings.arrangement })}
                        options={PAPERS.map((p) => ({ value: p.value, label: p.label }))}
                      />
                    </Field>
                    {settings.paper === "ticket" && <p className="type-body-sm m-0 text-text-soft">Each page is exactly one ticket: for a PDF, pre-cut card or roll stock your printer supports.</p>}
                    {settings.appearance === "stub" && (
                      <Switch checked={settings.monochrome} onCheckedChange={(v) => change({ monochrome: v })} label="Black and white (for thermal receipt printers)" />
                    )}
                    {settings.paper === "custom" && (
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Paper width" htmlFor="pt-pw">
                          <InputGroup
                            id="pt-pw"
                            inputMode="decimal"
                            value={sizeText.paperWidth}
                            suffix={<InputAddon variant="suffix">mm</InputAddon>}
                            onChange={(e) => {
                              const text = e.target.value.replace(/[^\d.,]/g, "");
                              setSizeText((t) => ({ ...t, paperWidth: text }));
                              change({ customPaper: { ...settings.customPaper, width: numberOr(text, 0) } });
                            }}
                          />
                        </Field>
                        <Field label="Paper height" htmlFor="pt-ph">
                          <InputGroup
                            id="pt-ph"
                            inputMode="decimal"
                            value={sizeText.paperHeight}
                            suffix={<InputAddon variant="suffix">mm</InputAddon>}
                            onChange={(e) => {
                              const text = e.target.value.replace(/[^\d.,]/g, "");
                              setSizeText((t) => ({ ...t, paperHeight: text }));
                              change({ customPaper: { ...settings.customPaper, height: numberOr(text, 0) } });
                            }}
                          />
                        </Field>
                      </div>
                    )}
                    {settings.paper !== "ticket" && (
                      <>
                        <Field label="Orientation">
                          <SegmentedControl
                            block
                            aria-label="Orientation"
                            value={settings.orientation}
                            onValueChange={(v) => change({ orientation: v as PrintSettings["orientation"] })}
                            options={[
                              { value: "portrait", label: "Portrait" },
                              { value: "landscape", label: "Landscape" },
                            ]}
                          />
                        </Field>
                        <Field label="On each page">
                          <SegmentedControl
                            block
                            aria-label="On each page"
                            value={settings.arrangement}
                            onValueChange={(v) => change({ arrangement: v as PrintSettings["arrangement"] })}
                            options={[
                              { value: "many", label: "As many as fit" },
                              { value: "one", label: "One ticket" },
                            ]}
                          />
                        </Field>
                        <div className="grid grid-cols-2 items-end gap-3">
                          <Field label="Margin" htmlFor="pt-margin" hint="Where the printer can't reach.">
                            <InputGroup
                              id="pt-margin"
                              inputMode="decimal"
                              value={sizeText.margin}
                              suffix={<InputAddon variant="suffix">mm</InputAddon>}
                              onChange={(e) => {
                                const text = e.target.value.replace(/[^\d.,]/g, "");
                                setSizeText((t) => ({ ...t, margin: text }));
                                change({ marginMm: Math.min(40, numberOr(text, 0)) });
                              }}
                            />
                          </Field>
                          <Switch checked={settings.cutLines} onCheckedChange={(v) => change({ cutLines: v })} label="Cut lines" />
                        </div>
                      </>
                    )}
                  </div>
                </Card>
              </section>
            )}

            {tickets.length > 1 && (
              <section className="flex flex-col gap-3">
                <h2 className="type-h3 m-0 px-1 text-text">Which tickets</h2>
                <Card>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="From ticket" htmlFor="pt-from">
                      <InputGroup id="pt-from" inputMode="numeric" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value.replace(/[^\d]/g, "") }))} />
                    </Field>
                    <Field label="To ticket" htmlFor="pt-to" hint={`Of ${formatNumber(tickets.length)}.`}>
                      <InputGroup id="pt-to" inputMode="numeric" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value.replace(/[^\d]/g, "") }))} />
                    </Field>
                  </div>
                </Card>
              </section>
            )}
          </div>

          <div className="flex flex-col gap-4 lg:sticky lg:top-6">
            <Card>
              <CardHeader title="Preview" subtitle={settings ? `${paperLabel}${settings.paper !== "ticket" ? `, ${settings.orientation}` : ""}` : undefined} />
              {!ready ? (
                <Skeleton shape="block" height={360} />
              ) : (
                <div className="flex flex-col gap-4">
                  <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                    <Measure label="Finished ticket" value={`${settings.ticket.width} × ${settings.ticket.height} mm`} />
                    <Measure label="Per page" value={sheet.perPage > 0 ? formatNumber(sheet.perPage) : "None fit"} />
                    <Measure label="Pages" value={sheet.pages > 0 ? formatNumber(sheet.pages) : "None"} />
                    <Measure label="QR size" value={check ? `${check.qrMm} mm` : "…"} />
                  </dl>
                  <PagePreview settings={settings} drawn={current} />
                </div>
              )}
            </Card>

            {blocking.map((message) => (
              <AlertCard key={message} tone="danger" title="Can't print like this yet" body={message} />
            ))}
            {blocking.length === 0 && check?.warnings.map((message) => <AlertCard key={message} tone="warning" title="Worth a look" body={message} />)}

            <Card>
              <div className="flex flex-col gap-3">
                <p className="type-body-sm m-0 text-text-soft">
                  {formatNumber(chosen.length)} {chosen.length === 1 ? "ticket" : "tickets"}. Each keeps its own code and QR. Printing again takes no extra places.
                  {parts > 1 ? ` Printed in ${parts} parts of up to ${PART_SIZE}, so your browser keeps up.` : ""}
                </p>
                {printing && (
                  <div className="flex flex-col gap-1.5" role="status">
                    <ProgressBar value={printing.total ? (printing.done / printing.total) * 100 : 0} />
                    <span className="type-body-sm text-text-soft">
                      Drawing ticket {formatNumber(printing.done)} of {formatNumber(printing.total)}
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: parts }, (_, part) => {
                    const start = from + part * PART_SIZE;
                    const end = Math.min(to, start + PART_SIZE - 1);
                    return (
                      <Button
                        key={part}
                        variant={part === 0 ? "primary" : "secondary"}
                        disabled={!ready || !check || blocking.length > 0 || printing !== null}
                        loading={printing?.part === part}
                        loadingLabel="Preparing"
                        onClick={() => void print(part)}
                      >
                        <Printer className="size-4" />
                        {parts > 1 ? `Print tickets ${formatNumber(start)}–${formatNumber(end)}` : "Print or save as PDF"}
                      </Button>
                    );
                  })}
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function textOf(settings: PrintSettings) {
  return {
    width: String(settings.ticket.width),
    height: String(settings.ticket.height),
    paperWidth: String(settings.customPaper.width),
    paperHeight: String(settings.customPaper.height),
    margin: String(settings.marginMm),
  };
}

function Measure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="type-body-sm text-text-soft">{label}</dt>
      <dd className="type-body m-0 font-medium text-text">{value}</dd>
    </div>
  );
}

/** The first page at true proportions, shrunk to fit the screen (the share of actual size is shown). */
function PagePreview({ settings, drawn }: { settings: PrintSettings; drawn: (DrawnTicket & { url: string })[] | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setRoom(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const sheet = layout(settings, drawn?.length ?? 1);
  const pagePx = { width: sheet.page.width * PX_PER_MM, height: sheet.page.height * PX_PER_MM };
  // Nothing to draw while the size is being typed or doesn't fit: the reason shows below the preview.
  const drawable = sheet.perPage > 0 && sheet.perPage <= 500 && !ticketSizeProblem(settings.ticket);
  const scale = room && drawable ? Math.min(1, room / pagePx.width, 520 / pagePx.height) : 0;
  const t = settings.ticket;
  const lines = settings.cutLines && settings.paper !== "ticket";

  return (
    <div ref={box} className="flex w-full flex-col items-center gap-2">
      {scale > 0 && (
        <div style={{ width: pagePx.width * scale, height: pagePx.height * scale }} className="relative overflow-hidden rounded-sm border border-border shadow">
          <div style={{ width: `${sheet.page.width}mm`, height: `${sheet.page.height}mm`, transform: `scale(${scale})`, transformOrigin: "top left" }} className="relative bg-paper">
            {sheet.perPage > 0 &&
              Array.from({ length: Math.min(sheet.perPage, drawn?.length ?? sheet.perPage) }, (_, index) => {
                const column = index % sheet.columns;
                const row = Math.floor(index / sheet.columns);
                const d = drawn?.[index];
                const fit = d ? fitInside(d, t) : null;
                return (
                  <div
                    key={index}
                    style={{ left: `${sheet.offset.left + column * t.width}mm`, top: `${sheet.offset.top + row * t.height}mm`, width: `${t.width}mm`, height: `${t.height}mm` }}
                    className={lines ? "absolute border border-dashed border-paper-line" : "absolute"}
                  >
                    {d && fit ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a local picture drawn in the browser
                      <img src={d.url} alt="" style={{ left: `${fit.left}mm`, top: `${fit.top}mm`, width: `${fit.width}mm`, height: `${fit.height}mm` }} className="absolute block" />
                    ) : (
                      <Skeleton shape="block" height="100%" />
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}
      {scale > 0 && <p className="type-body-sm m-0 text-text-faint">First page, shown at {Math.round(scale * 100)}% of actual size.</p>}
      {!drawable && <p className="type-body-sm m-0 text-text-faint">The preview appears once the ticket size fits the paper.</p>}
    </div>
  );
}
