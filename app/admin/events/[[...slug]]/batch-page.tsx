"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer, ScanLine, Undo2 } from "lucide-react";
import { useState } from "react";
import { useModuleAccess } from "@/components/ability-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { KpiCard } from "@/components/ui/kpi-card";
import { Skeleton, SkeletonStack } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { assetUrl } from "@/lib/api-client";
import type { StaffEvent } from "@/lib/api/events";
import { describeApiError } from "@/lib/api/errors";
import { getBatch, getBatchPrint } from "@/lib/api/ticket-batches";
import type { TicketBatchPrint } from "@/lib/api/ticket-batches";
import { MODULE_CODES } from "@/lib/constants/modules";
import { formatMomentShort } from "@/lib/ethiopian-datetime";
import { formatNumber } from "@/lib/format";
import { formatPrice } from "@/lib/price";
import { batchQk } from "@/lib/query-keys";
import { useEventTicketDesign } from "@/lib/use-event-ticket-design";
import { PrintTickets } from "./print-tickets";
import { ReturnPrinted } from "./return-printed";

type Mode = "view" | "print" | "return";

/**
 * One printed batch: its three counts (issued, returned, scanned), Print (or reprint, with the same codes) and Return
 * unused tickets. The codes are read only for printing, with Guests › create.
 */
export function BatchPage({ event, batchId, onBack }: { event: StaffEvent; batchId: string; onBack: () => void }) {
  const orgId = event.organization_id;
  const { can } = useModuleAccess();
  const canPrint = can("create", MODULE_CODES.REGISTRATIONS);
  const canReturn = can("update", MODULE_CODES.REGISTRATIONS) && event.status !== "CANCELLED";
  const [mode, setMode] = useState<Mode>("view");
  const query = useQuery({ queryKey: batchQk.detail(orgId, event.id, batchId), queryFn: ({ signal }) => getBatch(orgId, event.id, batchId, signal) });
  const back = (
    <Button variant="secondary" onClick={onBack}>
      <ArrowLeft className="size-4" />
      Back to event
    </Button>
  );

  if (query.isPending) {
    return (
      <SkeletonStack>
        <Skeleton shape="title" />
        <Skeleton shape="block" />
      </SkeletonStack>
    );
  }
  if (query.isError) {
    return <EmptyState size="lg" tone="danger" title="We couldn't load this batch" description={describeApiError(query.error, "batch")} actions={back} />;
  }
  const batch = query.data;

  if (mode === "print") return <BatchPrint event={event} batchId={batchId} onBack={() => setMode("view")} />;
  if (mode === "return") return <ReturnPrinted event={event} batch={batch} onBack={() => setMode("view")} />;

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="type-h1 m-0 text-text">Batch {batch.number}</h1>
          <p className="type-body m-0 text-text-soft">
            {batch.ticket_type.name} · {formatPrice(batch.price.amount, batch.price.currency)} each · created {formatMomentShort(batch.issued_at, event.timezone)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {back}
          {canReturn && (
            <Button variant="secondary" onClick={() => setMode("return")}>
              <Undo2 className="size-4" />
              Return unused tickets
            </Button>
          )}
          {canPrint && (
            <Button onClick={() => setMode("print")}>
              <Printer className="size-4" />
              Print tickets
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label="Issued" value={formatNumber(batch.counts.issued)} icon={<Printer />} />
        <KpiCard label="Returned" value={formatNumber(batch.counts.returned)} icon={<Undo2 />} />
        <KpiCard label="Scanned" value={formatNumber(batch.counts.scanned)} icon={<ScanLine />} />
      </div>

      <Card>
        <div className="flex flex-col gap-1">
          <p className="type-body m-0 text-text">Hand these tickets out or sell them anywhere. Each one lets one guest in, with one scan.</p>
          <p className="type-body-sm m-0 text-text-soft">
            Issued is what was printed. Returned counts unsold tickets given back, whose places are free again. Scanned counts guests let in. A ticket
            neither returned nor scanned may still be for sale, or already with a guest who hasn&apos;t arrived.
          </p>
        </div>
      </Card>
    </div>
  );
}

/** Printing (or reprinting) the batch: the codes come from the print view; reprints skip unusable tickets by default. */
function BatchPrint({ event, batchId, onBack }: { event: StaffEvent; batchId: string; onBack: () => void }) {
  const orgId = event.organization_id;
  const saved = useEventTicketDesign(orgId, event.id);
  const [includeAll, setIncludeAll] = useState(false);
  const query = useQuery({ queryKey: batchQk.print(orgId, event.id, batchId), queryFn: ({ signal }) => getBatchPrint(orgId, event.id, batchId, signal) });

  if (query.isPending || saved.loading) {
    return (
      <SkeletonStack>
        <Skeleton shape="title" />
        <Skeleton shape="block" height={360} />
      </SkeletonStack>
    );
  }
  if (query.isError) {
    return (
      <EmptyState
        size="lg"
        tone="danger"
        title="We couldn't load the tickets to print"
        description={describeApiError(query.error, "batch")}
        actions={
          <Button variant="secondary" onClick={onBack}>
            Back to batch
          </Button>
        }
      />
    );
  }
  const data: TicketBatchPrint = query.data;
  const usable = data.tickets.filter((t) => t.state === "AVAILABLE");
  const left = data.tickets.length - usable.length;
  const shown = includeAll ? data.tickets : usable;
  const venue = data.event.venue ? [data.event.venue.name, data.event.venue.city].filter(Boolean).join(", ") : null;

  return (
    <PrintTickets
      title={`Print batch ${data.batch.number}`}
      subtitle={`${data.batch.ticket_type.name} · ${formatPrice(data.batch.price.amount, data.batch.price.currency)} each. The same codes every time you print.`}
      event={{
        name: data.event.name,
        organizerName: data.event.organization.name,
        startsAt: data.event.starts_at,
        doorsOpenAt: data.event.doors_open_at,
        timeZone: data.event.timezone,
        venue,
        coverUrl: event.cover ? assetUrl(event.cover.url) : null,
      }}
      tickets={shown.map((t) => ({ code: t.code, ticketTypeName: data.batch.ticket_type.name, price: data.batch.price, guest: null }))}
      look={saved.look}
      onBack={onBack}
      backLabel="Back to batch"
      notice={
        left > 0 && !includeAll
          ? `${formatNumber(left)} ${left === 1 ? "ticket is" : "tickets are"} left out: already used, returned or cancelled, so they can't get anyone in.`
          : null
      }
      extra={left > 0 ? <Switch checked={includeAll} onCheckedChange={setIncludeAll} label="Include used, returned and cancelled tickets" /> : undefined}
    />
  );
}
