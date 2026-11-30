"use client";

import { Bluetooth, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { AlertCard } from "@/components/ui/alert-card";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Note } from "@/components/ui/note";
import { ProgressBar } from "@/components/ui/progress-bar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import { formatNumber } from "@/lib/format";
import { QR_MIN_MM, QR_WARN_MM } from "@/lib/print-sheet";
import {
  PAPER_DOTS,
  bluetoothSupported,
  canvasToEscPos,
  connectPrinter,
  forgetPrinter,
  friendlyError,
  isAndroid,
  pickSerialPort,
  printBluetooth,
  printRawBT,
  printSerial,
  printerName,
  safeMode,
  savePaper,
  savedPaper,
  serialSupported,
  setSafeMode,
} from "@/lib/thermal-printer";
import type { PaperWidth, SerialPortLike } from "@/lib/thermal-printer";

type Route = "bluetooth" | "usb" | "rawbt";

interface MobilePrinterCardProps {
  /** How many tickets this run prints. */
  count: number;
  /** The number the run's first ticket has in the batch (for "Stopped at ticket 7"). */
  firstNumber: number;
  /** Draws ticket `index` of the run for a printer `dots` wide: a 1-bit canvas, and its QR's printed size in mm. */
  render: (index: number, dots: number) => Promise<{ canvas: HTMLCanvasElement; qrMm: number }>;
  /** Changes when the look or size changes, so the QR check and preview are worked out again. */
  renderKey: string;
  /** Set when the chosen size can't be drawn yet. */
  problem: string | null;
}

/**
 * Printing straight to a mobile (thermal) printer, as Bora does: Bluetooth from Chrome or Edge, a USB cable on a
 * computer, or the RawBT app on Android. Each ticket is drawn at the printer's width and sent one at a time, so a run
 * that stops (printer off, out of range) can continue from the ticket that didn't print. Printing takes no places.
 */
export function MobilePrinterCard({ count, firstNumber, render, renderKey, problem }: MobilePrinterCardProps) {
  // What this browser can do (read once, in the browser).
  const [can] = useState(() => ({ bluetooth: bluetoothSupported(), usb: serialSupported(), android: isAndroid() }));
  const [paper, setPaper] = useState<PaperWidth>(() => savedPaper());
  const [safe, setSafe] = useState(() => safeMode());
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ ticket: number; share: number } | null>(null);
  const [status, setStatus] = useState<{ text: string; tone: "info" | "success" | "danger" } | null>(null);
  const [stopped, setStopped] = useState<{ index: number; route: Route } | null>(null);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [qr, setQr] = useState<{ key: string; mm: number } | null>(null);
  const dots = PAPER_DOTS[paper];
  const checkKey = `${renderKey}|${dots}`;

  // The QR's printed size on this printer, worked out from the first ticket whenever the look, size or paper changes.
  useEffect(() => {
    if (problem || count === 0) return;
    let cancelled = false;
    void render(0, dots)
      .then(({ qrMm }) => !cancelled && setQr({ key: checkKey, mm: qrMm }))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // `checkKey` stands for the look and the paper.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkKey, problem, count]);
  const qrMm = qr?.key === checkKey ? qr.mm : null;
  const tooSmall = qrMm !== null && qrMm < QR_MIN_MM;

  if (!can.bluetooth && !can.usb && !can.android) {
    return (
      <Card>
        <CardHeader title="Mobile printer" />
        <Note>Printing straight to a mobile printer needs Chrome or Edge on Android or a computer (not iPhone, Safari or Firefox). Use Print or save as PDF instead.</Note>
      </Card>
    );
  }

  function choosePaper(next: PaperWidth) {
    setPaper(next);
    savePaper(next);
    setPreview(null);
  }

  /** Prints from ticket `start` of the run. The printer is connected first: its chooser only opens right after a tap. */
  async function print(route: Route, start = 0, pick = false) {
    setBusy(true);
    setStopped(null);
    setStatus({ text: route === "bluetooth" ? "Connecting to the printer…" : "Preparing…", tone: "info" });
    let port: SerialPortLike | null = null;
    let name: string | null = null;
    try {
      if (route === "bluetooth") name = await connectPrinter(pick);
      else if (route === "usb") port = await pickSerialPort();
    } catch (error) {
      setStatus({ text: friendlyError(error), tone: "danger" });
      setBusy(false);
      return;
    }

    if (route === "rawbt") {
      // RawBT takes the whole run at once (the browser hands over to the app).
      try {
        const parts: Uint8Array[] = [];
        for (let i = start; i < count; i += 1) {
          setProgress({ ticket: i + 1, share: 0 });
          parts.push(canvasToEscPos((await render(i, dots)).canvas));
        }
        const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
        let at = 0;
        for (const p of parts) {
          all.set(p, at);
          at += p.length;
        }
        printRawBT(all);
        setStatus({ text: "Sent to the RawBT app.", tone: "success" });
      } catch (error) {
        setStatus({ text: friendlyError(error), tone: "danger" });
      } finally {
        setProgress(null);
        setBusy(false);
      }
      return;
    }

    for (let i = start; i < count; i += 1) {
      try {
        setProgress({ ticket: i + 1, share: 0 });
        const bytes = canvasToEscPos((await render(i, dots)).canvas);
        if (port) await printSerial(bytes, port);
        else await printBluetooth(bytes, (share) => setProgress({ ticket: i + 1, share }));
      } catch (error) {
        setStopped({ index: i, route });
        setStatus({ text: `${friendlyError(error)} Stopped at ticket ${formatNumber(firstNumber + i)}; the ones before it printed.`, tone: "danger" });
        setProgress(null);
        setBusy(false);
        return;
      }
    }
    const where = port ? "the USB printer" : (name ?? printerName() ?? "the printer");
    const done = count - start;
    setStatus({ text: `Printed ${formatNumber(done)} ${done === 1 ? "ticket" : "tickets"} on ${where}.`, tone: "success" });
    toast.success(`Printed on ${where}`, { body: `${formatNumber(done)} ${done === 1 ? "ticket" : "tickets"}.` });
    setProgress(null);
    setBusy(false);
  }

  async function showPreview() {
    try {
      const shown: string[] = [];
      for (let i = 0; i < Math.min(3, count); i += 1) shown.push((await render(i, dots)).canvas.toDataURL());
      setPreview(shown);
    } catch (error) {
      setStatus({ text: friendlyError(error), tone: "danger" });
    }
  }

  const disabled = busy || Boolean(problem) || tooSmall || count === 0;
  const mainRoute: Route = can.bluetooth ? "bluetooth" : can.usb ? "usb" : "rawbt";

  return (
    <Card>
      <CardHeader
        title="Mobile printer"
        subtitle={`Straight to a ${paper} mm thermal printer, one ticket at a time, black and white${qrMm !== null ? ` · QR ${qrMm} mm` : ""}.`}
      />
      <div className="flex flex-col gap-3">
        {tooSmall && <AlertCard tone="danger" title="QR too small on this printer" body={`It would print at ${qrMm} mm. Choose the 80 mm paper, or the compact stub look.`} />}
        {!tooSmall && qrMm !== null && qrMm < QR_WARN_MM && (
          <AlertCard tone="warning" title="Worth a look" body={`The QR prints at ${qrMm} mm on this printer. It scans up close; the compact stub gives a larger QR.`} />
        )}
        {status && status.tone === "danger" ? (
          <AlertCard tone="danger" title="Printing stopped" body={status.text} />
        ) : status ? (
          <p className="type-body-sm m-0 text-text-soft" role="status">
            {status.text}
          </p>
        ) : null}
        {progress && (
          <div className="flex flex-col gap-1.5" role="status">
            <ProgressBar value={((progress.ticket - 1 + progress.share) / Math.max(1, count)) * 100} />
            <span className="type-body-sm text-text-soft">
              Ticket {formatNumber(firstNumber + progress.ticket - 1)} · {Math.round(progress.share * 100)}%
            </span>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {stopped && (
            <Button disabled={busy} onClick={() => void print(stopped.route, stopped.index)}>
              <Printer className="size-4" />
              Continue from ticket {formatNumber(firstNumber + stopped.index)}
            </Button>
          )}
          <Button variant={stopped ? "secondary" : "primary"} disabled={disabled} loading={busy} loadingLabel="Printing" onClick={() => void print(mainRoute)}>
            {mainRoute === "bluetooth" ? <Bluetooth className="size-4" /> : <Printer className="size-4" />}
            Print {formatNumber(count)} on mobile printer
          </Button>
          <Button variant="secondary" onClick={() => setMore((m) => !m)}>
            {more ? "Fewer options" : "Printer options"}
          </Button>
        </div>

        {more && (
          <div className="flex flex-col gap-3 border-t border-border pt-3">
            <Field label="Paper width">
              <SegmentedControl
                block
                aria-label="Paper width"
                value={String(paper)}
                onValueChange={(v) => choosePaper(v === "80" ? 80 : 58)}
                options={[
                  { value: "58", label: "58 mm" },
                  { value: "80", label: "80 mm" },
                ]}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              {can.bluetooth && (
                <Button variant="secondary" disabled={disabled} onClick={() => void print("bluetooth", 0, true)}>
                  Choose another Bluetooth printer
                </Button>
              )}
              {can.android && (
                <Button variant="secondary" disabled={disabled} onClick={() => void print("rawbt")}>
                  Print with the RawBT app
                </Button>
              )}
              {can.usb && (
                <Button variant="secondary" disabled={disabled} onClick={() => void print("usb")}>
                  USB cable
                </Button>
              )}
              <Button variant="secondary" disabled={busy || Boolean(problem) || count === 0} onClick={() => void showPreview()}>
                Preview
              </Button>
              {can.bluetooth && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void forgetPrinter().then(() => setStatus({ text: "Printer forgotten. You'll choose it again next time.", tone: "info" }))
                  }
                >
                  Forget printer
                </Button>
              )}
            </div>
            {can.bluetooth && (
              <Switch
                checked={safe}
                onCheckedChange={(v) => {
                  setSafeMode(v);
                  setSafe(v);
                }}
                label="Safe mode: smaller Bluetooth packets, slower, fixes jumbled or half-printed tickets"
              />
            )}
            {preview && (
              <div className="flex flex-wrap items-start gap-3">
                {preview.map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element -- a picture drawn in the browser
                  <img key={i} src={src} alt={`Ticket ${i + 1} as the printer prints it`} className="w-48 border border-border bg-paper" style={{ imageRendering: "pixelated" }} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
