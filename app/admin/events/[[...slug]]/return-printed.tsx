"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Camera, CameraOff, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Note } from "@/components/ui/note";
import { Pill } from "@/components/ui/pill";
import type { PillTone } from "@/components/ui/pill";
import { Table } from "@/components/ui/table";
import type { ColumnDef } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toaster";
import type { StaffEvent } from "@/lib/api/events";
import { describeApiError } from "@/lib/api/errors";
import { MAX_CODES_PER_RETURN, returnBatchCodes } from "@/lib/api/ticket-batches";
import type { BatchReturnOutcome, TicketBatch } from "@/lib/api/ticket-batches";
import { formatNumber } from "@/lib/format";
import { batchQk, registrationQk } from "@/lib/query-keys";
import { useQrScanner } from "@/lib/use-qr-scanner";

/** A ticket code: 8 characters from the code alphabet (no 0, O, 1, I or L). */
const CODE = /^[A-HJKMNP-Z2-9]{8}$/;

const OUTCOME_TEXT: Record<BatchReturnOutcome, string> = {
  RETURNED: "Returned: place freed",
  ALREADY_RETURNED: "Already returned",
  ALREADY_ADMITTED: "Already used at the door",
  NOT_RETURNABLE: "Can't be returned (cancelled with the event)",
  NOT_IN_BATCH: "Not a ticket of this batch",
};
/** A one-off result of this request (not a record's state), so a plain pill in the matching tone. */
const OUTCOME_TONE: Record<BatchReturnOutcome, PillTone> = {
  RETURNED: "success",
  ALREADY_RETURNED: "neutral",
  ALREADY_ADMITTED: "warning",
  NOT_RETURNABLE: "warning",
  NOT_IN_BATCH: "danger",
};

/** Codes in any form people type or paste: lower case, spaces, commas, one per line. Duplicates count once. */
function codesFrom(text: string): string[] {
  return [...new Set(text.toUpperCase().split(/[\s,;]+/).map((c) => c.replace(/[^A-Z0-9]/g, "")).filter(Boolean))];
}

/**
 * Unsold printed tickets given back: scan them with the camera or type or paste their codes, check the list, then
 * return them together. Each code is voided and its place freed once; a used ticket can't be returned. Each code
 * shows its own result, and returning the same codes again changes nothing.
 */
export function ReturnPrinted({ event, batch, onBack }: { event: StaffEvent; batch: TicketBatch; onBack: () => void }) {
  const queryClient = useQueryClient();
  const orgId = event.organization_id;
  const [codes, setCodes] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState<string | undefined>();
  const [results, setResults] = useState<{ code: string; outcome: BatchReturnOutcome }[] | null>(null);
  const { camera, videoRef, canvasRef, start: startCamera, stop: stopCamera } = useQrScanner((code) => {
    if (!CODE.test(code)) return;
    setCodes((list) => (list.includes(code) ? list : [...list, code]));
    if (typeof navigator.vibrate === "function") navigator.vibrate(60);
  });

  function addTyped() {
    const found = codesFrom(typed);
    const bad = found.filter((c) => !CODE.test(c));
    if (found.length === 0) return;
    setCodes((list) => [...list, ...found.filter((c) => CODE.test(c) && !list.includes(c))]);
    setTyped(bad.join(" "));
    setTypedError(bad.length ? `${bad.length === 1 ? "This doesn't look" : "These don't look"} like a ticket code: ${bad.join(", ")}. A code has 8 letters and numbers.` : undefined);
  }

  const run = useMutation({
    mutationFn: async (list: string[]) => {
      const all: { code: string; outcome: BatchReturnOutcome }[] = [];
      for (let start = 0; start < list.length; start += MAX_CODES_PER_RETURN) {
        all.push(...(await returnBatchCodes(orgId, event.id, batch.id, list.slice(start, start + MAX_CODES_PER_RETURN))).results);
      }
      return all;
    },
    onSuccess: (all) => {
      setResults(all);
      setCodes([]);
      void queryClient.invalidateQueries({ queryKey: batchQk.all(orgId, event.id) });
      void queryClient.invalidateQueries({ queryKey: registrationQk.all(orgId, event.id) });
      const returned = all.filter((r) => r.outcome === "RETURNED").length;
      toast.success(returned === 1 ? "1 ticket returned" : `${formatNumber(returned)} tickets returned`, {
        body: returned > 0 ? "Their places are free again and their codes no longer work." : "Nothing new was returned.",
      });
    },
  });

  const listColumns: ColumnDef<{ code: string }>[] = [
    { key: "code", header: "Code", primary: true, filterValue: (r) => r.code, render: (r) => <code className="font-mono text-text">{r.code}</code> },
    {
      key: "remove",
      header: "",
      render: (r) => <IconButton aria-label={`Remove ${r.code}`} onClick={() => setCodes((list) => list.filter((c) => c !== r.code))} icon={<Trash2 />} />,
    },
  ];
  const resultColumns: ColumnDef<{ code: string; outcome: BatchReturnOutcome }>[] = [
    { key: "code", header: "Code", primary: true, filterValue: (r) => r.code, render: (r) => <code className="font-mono text-text">{r.code}</code> },
    { key: "outcome", header: "Result", filterValue: (r) => OUTCOME_TEXT[r.outcome], render: (r) => <Pill tone={OUTCOME_TONE[r.outcome]} size="sm">{OUTCOME_TEXT[r.outcome]}</Pill> },
  ];

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="type-h1 m-0 text-text">Return unused tickets</h1>
          <p className="type-body m-0 text-text-soft">
            Batch {batch.number} · {batch.ticket_type.name}. Only the exact tickets in your hands: each is voided and its place freed.
          </p>
        </div>
        <Button variant="secondary" onClick={onBack}>
          <ArrowLeft className="size-4" />
          Back to batch
        </Button>
      </div>

      {run.isError && <ErrorBanner>{describeApiError(run.error, "ticket")}</ErrorBanner>}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Scan" subtitle="Hold each ticket's QR in front of the camera." />
            <div className="flex flex-col gap-3">
              <div className={camera === "on" ? "relative overflow-hidden rounded-md bg-paper-ink" : "hidden"}>
                <video ref={videoRef} muted playsInline className="block aspect-video w-full object-cover" />
              </div>
              <canvas ref={canvasRef} className="hidden" />
              {camera === "blocked" && <Note>The camera isn&apos;t available. Allow it in the browser, or type the codes instead.</Note>}
              {camera === "on" ? (
                <Button variant="secondary" onClick={stopCamera}>
                  <CameraOff className="size-4" />
                  Stop camera
                </Button>
              ) : (
                <Button variant="secondary" loading={camera === "starting"} loadingLabel="Starting" onClick={() => void startCamera()}>
                  <Camera className="size-4" />
                  Start camera
                </Button>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Type or paste" subtitle="Several at once is fine: one per line, or separated by spaces." />
            <div className="flex flex-col gap-3">
              <Field label="Codes" htmlFor="rp-codes" error={typedError}>
                <Textarea id="rp-codes" value={typed} error={!!typedError} onChange={(e) => setTyped(e.target.value)} placeholder="K7M2Q9XP" />
              </Field>
              <Button variant="secondary" onClick={addTyped} disabled={!typed.trim()}>
                Add to the list
              </Button>
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Table
            columns={listColumns}
            data={codes.map((code) => ({ code }))}
            getRowId={(r) => r.code}
            title={codes.length ? `${formatNumber(codes.length)} to return` : "To return"}
            searchable={false}
            filters={false}
            emptyState={<p className="type-body-sm m-0 p-4 text-text-soft">Scanned and typed codes appear here. Check them, then return them together.</p>}
          />
          <Button onClick={() => run.mutate(codes)} disabled={codes.length === 0} loading={run.isPending} loadingLabel="Returning">
            <Undo2 className="size-4" />
            {codes.length > 1 ? `Return ${formatNumber(codes.length)} tickets` : "Return ticket"}
          </Button>
          {results && (
            <Table
              columns={resultColumns}
              data={results}
              getRowId={(r) => r.code}
              title="Results"
              searchable={false}
              filters={false}
            />
          )}
        </div>
      </div>
    </div>
  );
}
