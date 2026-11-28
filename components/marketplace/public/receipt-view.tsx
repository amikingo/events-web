"use client";

import { ReceiptText } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Note } from "@/components/ui/note";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { SummaryCard } from "@/components/ui/summary-card";
import { ApiError } from "@/lib/api-client";
import { describeApiError } from "@/lib/api/errors";
import { getReceipt } from "@/lib/api/receipts";
import type { Receipt } from "@/lib/api/receipts";
import { formatMomentFull } from "@/lib/ethiopian-datetime";
import { formatPrice } from "@/lib/price";

/** The key after the `#` of the link. */
function subscribeToHash(changed: () => void) {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
}

function ReceiptCard({ receipt }: { receipt: Receipt }) {
  const { event, organization, payment, currency } = receipt;
  const zone = event.timezone;
  const venue = event.venue ? [event.venue.name, event.venue.city].filter(Boolean).join(", ") : null;
  const cancelled = receipt.cancelled_count;
  const details = [
    { label: "Sold by", value: organization.name },
    { label: "Ordered", value: formatMomentFull(receipt.ordered_at, zone) },
    ...(receipt.paid_at ? [{ label: "Paid", value: formatMomentFull(receipt.paid_at, zone) }] : []),
    ...(payment ? [{ label: "Paid with", value: "Cheche Pay" }] : []),
    ...(payment?.transaction_id ? [{ label: "Transaction", value: <span className="break-all font-mono">{payment.transaction_id}</span> }] : []),
    ...(receipt.buyer_mobile ? [{ label: "Phone", value: <span className="font-mono">{receipt.buyer_mobile}</span> }] : []),
  ];

  return (
    <Card>
      <div className="flex flex-col gap-5">
        <CardHeader className="mb-0" title="Receipt" subtitle={`Order ${receipt.reference}`} action={<StatusPill kind="ticketOrder" status={receipt.status} />} />

        <div className="flex flex-col gap-1">
          <h1 className="m-0 type-h2 text-text">{event.name}</h1>
          {event.starts_at && <p className="m-0 type-body-sm text-text-soft">{formatMomentFull(event.starts_at, zone)}</p>}
          {venue && <p className="m-0 type-body-sm text-text-soft">{venue}</p>}
        </div>

        <SummaryCard
          className="border-t border-border pt-3"
          rows={receipt.items.map((item) => ({ label: `${item.quantity} × ${item.ticket_type}`, value: formatPrice(item.amount, currency) }))}
          total={{ label: payment ? "Total paid" : "Total", value: formatPrice(receipt.total_amount, currency) }}
        />

        <SummaryCard className="border-t border-border pt-3 [&_b]:text-right" rows={details} />

        {payment?.test && <Note className="mt-0">This was a test payment. No money was taken.</Note>}
        {receipt.status === "REFUND_REQUIRED" && <Note className="mt-0">Paid after the places were released. The organizer will refund you.</Note>}
        {cancelled > 0 && (
          <Note className="mt-0">
            {cancelled === receipt.ticket_count ? "These tickets were cancelled after the order." : `${cancelled} of these ${receipt.ticket_count} tickets ${cancelled === 1 ? "was" : "were"} cancelled after the order.`}
          </Note>
        )}
      </div>
    </Card>
  );
}

/** The receipt a buyer opens from the order SMS: what was bought, the total and the payment. No ticket codes. */
export function ReceiptView({ reference }: { reference: string }) {
  // Unknown while the page is made on the server (undefined): the server never receives what follows the `#`.
  const key = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash.slice(1),
    () => undefined,
  );
  const [attempt, setAttempt] = useState(0);
  // What was found for which request, so an older answer is never shown for a newer link.
  const request = `${reference}#${key}#${attempt}`;
  const [found, setFound] = useState<{ request: string; receipt?: Receipt; missing?: boolean; failure?: string } | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    getReceipt(reference, key, controller.signal)
      .then((receipt) => setFound({ request, receipt }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        // A wrong key is 404; a malformed one is refused as invalid (400).
        const missing = error instanceof ApiError && (error.status === 404 || error.code === "validation_error");
        setFound({ request, missing, failure: missing ? undefined : describeApiError(error, "receipt") });
      });
    return () => controller.abort();
  }, [reference, key, request]);

  const result = found?.request === request ? found : null;

  if (key === "" || result?.missing) {
    return <EmptyState size="lg" icon={<ReceiptText />} title="We couldn't find this receipt" description="Open the whole link from your ticket SMS." />;
  }
  if (result?.failure) {
    return (
      <EmptyState
        size="lg"
        tone="danger"
        title="We couldn't load your receipt"
        description={result.failure}
        actions={
          <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        }
      />
    );
  }
  if (!result?.receipt) {
    return (
      <Card>
        <div className="flex flex-col gap-3">
          <Skeleton shape="title" />
          <Skeleton shape="line" />
          <Skeleton shape="block" />
        </div>
      </Card>
    );
  }
  return <ReceiptCard receipt={result.receipt} />;
}
