"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Eye, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Note } from "@/components/ui/note";
import { Table } from "@/components/ui/table";
import type { ColumnDef } from "@/components/ui/table";
import type { StaffEvent } from "@/lib/api/events";
import { describeApiError } from "@/lib/api/errors";
import { listBatches } from "@/lib/api/ticket-batches";
import type { TicketBatch } from "@/lib/api/ticket-batches";
import { formatMomentShort } from "@/lib/ethiopian-datetime";
import { formatNumber } from "@/lib/format";
import { formatPrice } from "@/lib/price";
import { batchQk } from "@/lib/query-keys";

export const batchPath = (eventId: string, batchId: string) => `/admin/events/${eventId}/batches/${batchId}`;
export const newBatchPath = (eventId: string) => `/admin/events/${eventId}/batches/new`;

/** Why no new batch can be printed for this event right now, or null when it can (draft or published, not ended). */
export function batchBlockedReason(event: StaffEvent, now: number): string | null {
  if (event.status === "CANCELLED") return "This event was cancelled, so no new tickets can be printed.";
  if (event.status === "CLOSED") return "This event is closed, so no new tickets can be printed.";
  if (event.ends_at && Date.parse(event.ends_at) <= now) return "This event has ended, so no new tickets can be printed. Existing batches can still be reprinted and returned.";
  return null;
}

/**
 * The event's printed ticket batches, newest first: the ticket type, the face value and exactly three counts (issued,
 * returned, scanned). No codes here: they're only on a batch's print screen. A row opens the batch.
 */
export function PrintedTicketsTab({ event, canCreate }: { event: StaffEvent; canCreate: boolean }) {
  const router = useRouter();
  const orgId = event.organization_id;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const params = { page, pageSize };
  const list = useQuery({
    queryKey: batchQk.list(orgId, event.id, params),
    queryFn: ({ signal }) => listBatches(orgId, event.id, params, signal),
    placeholderData: keepPreviousData,
  });
  // Paper tickets for a published or draft event that hasn't ended (read when the tab opens). The button always shows
  // to staff who may print; when printing isn't possible it's switched off and the reason is said above the list.
  const [openedAt] = useState(() => Date.now());
  const blocked = batchBlockedReason(event, openedAt);
  const newBatch = canCreate && (
    <Button disabled={blocked !== null} onClick={() => router.push(newBatchPath(event.id))}>
      <Printer className="size-4" />
      Print a batch
    </Button>
  );

  const columns: ColumnDef<TicketBatch>[] = [
    { key: "batch", header: "Batch", primary: true, filterValue: (b) => String(b.number), accessor: (b) => `Batch ${b.number}` },
    { key: "type", header: "Ticket type", filterValue: (b) => b.ticket_type.name, accessor: (b) => b.ticket_type.name },
    { key: "price", header: "Face value", numeric: true, filterValue: (b) => b.price.amount, accessor: (b) => formatPrice(b.price.amount, b.price.currency) },
    { key: "issued", header: "Issued", numeric: true, filterValue: (b) => String(b.counts.issued), accessor: (b) => formatNumber(b.counts.issued) },
    { key: "returned", header: "Returned", numeric: true, filterValue: (b) => String(b.counts.returned), accessor: (b) => formatNumber(b.counts.returned) },
    { key: "scanned", header: "Scanned", numeric: true, filterValue: (b) => String(b.counts.scanned), accessor: (b) => formatNumber(b.counts.scanned) },
    // When the batch was made (its places set aside), not when paper came out: printing isn't recorded.
    { key: "issuedAt", header: "Created", filterValue: (b) => b.issued_at, accessor: (b) => formatMomentShort(b.issued_at, event.timezone) },
  ];

  if (list.isError) {
    return <EmptyState size="sm" tone="danger" title="We couldn't load the printed tickets" description={describeApiError(list.error, "batch")} />;
  }

  return (
    <div className="flex flex-col gap-3">
      {canCreate && blocked && <Note>{blocked}</Note>}
      <Table
      columns={columns}
      data={list.data?.data ?? []}
      getRowId={(b) => b.id}
      title="Printed tickets"
      loading={list.isPending}
      page={page}
      onPageChange={setPage}
      rowsPerPage={pageSize}
      onRowsPerPageChange={(size) => {
        setPageSize(size);
        setPage(1);
      }}
      totalRows={list.data?.totalItems ?? 0}
      searchable={false}
      filters={false}
      onRowClick={(b) => router.push(batchPath(event.id, b.id))}
      rowActions={() => [{ key: "view", label: "Open batch", icon: <Eye />, view: true, onClick: (b: TicketBatch) => router.push(batchPath(event.id, b.id)) }]}
      toolbarActions={newBatch || undefined}
      emptyState={
        <EmptyState
          title="No printed tickets yet"
          description="Set aside some of this event's places as paper tickets to sell or hand out anywhere. Each guest gets in with one scan."
          actions={newBatch || undefined}
        />
      }
      />
    </div>
  );
}
