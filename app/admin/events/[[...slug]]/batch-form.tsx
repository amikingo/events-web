"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Printer, Ticket, Wallet } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Field } from "@/components/ui/field";
import { IconTile } from "@/components/ui/icon-tile";
import { InputAddon, InputGroup } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TextLink } from "@/components/ui/text-link";
import { toast } from "@/components/ui/toaster";
import { ApiError } from "@/lib/api-client";
import { listTicketTypes } from "@/lib/api/events";
import type { StaffEvent } from "@/lib/api/events";
import { describeApiError } from "@/lib/api/errors";
import { MAX_TICKETS_PER_BATCH, issueBatch } from "@/lib/api/ticket-batches";
import { newIdempotencyKey } from "@/lib/checkout";
import { formatMomentShort } from "@/lib/ethiopian-datetime";
import { formatNumber } from "@/lib/format";
import { PRICE_PATTERN, formatPrice, isFreePrice } from "@/lib/price";
import { batchQk, eventQk, registrationQk } from "@/lib/query-keys";
import { useAtTime } from "@/lib/use-at-time";

/** A line of the summary card: an icon and a value, or a faint placeholder when it's empty. */
function SummaryLine({ icon, value, empty }: { icon: ReactNode; value: string; empty: string }) {
  return (
    <p className={value ? "type-body-sm m-0 flex min-w-0 items-center gap-2 text-text-soft" : "type-body-sm m-0 flex items-center gap-2 text-text-faint"}>
      <span className="flex-none [&_svg]:size-4">{icon}</span>
      <span className="truncate">{value || empty}</span>
    </p>
  );
}

const DETAIL_NAMES: Record<string, string> = { name: "name", mobile: "mobile", email: "email", affiliation: "affiliation", country: "country" };

/**
 * Print a batch: one ticket type, how many, and the face value printed on them. The places are taken at once from
 * the event's (and the type's) capacity; no buyer, shop, seller or place of sale is recorded. One retry key per open
 * form, so pressing twice still makes one batch.
 */
export function BatchForm({ event, onDone, onOrders }: { event: StaffEvent; onDone: (batchId?: string) => void; onOrders: () => void }) {
  const queryClient = useQueryClient();
  const orgId = event.organization_id;
  const ticketTypes = useQuery({ queryKey: eventQk.tickets(orgId, event.id), queryFn: ({ signal }) => listTicketTypes(orgId, event.id, signal) });
  const active = (ticketTypes.data ?? []).filter((t) => t.is_active);
  useAtTime((ticketTypes.data ?? []).map((t) => t.price_valid_until), () => void ticketTypes.refetch());

  const [typeId, setTypeId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ type?: string; quantity?: string; price?: string }>({});
  const [failure, setFailure] = useState<ReactNode>(null);
  const [key, setKey] = useState(newIdempotencyKey);

  const type = active.find((t) => t.id === typeId);
  // The face value starts at what a new order pays right now; staff may change it.
  const shownPrice = price ?? (type ? (isFreePrice(type.effective_price) ? "" : type.effective_price.replace(/\.00$/, "")) : "");
  const count = Number(quantity) || 0;
  const currency = type?.currency ?? active[0]?.currency ?? "ETB";
  // Blank tickets need every question of the event's registration form to be optional or hidden (2 December 2026: a
  // required question of its own, like a session choice, counts too). An older API without the form: its settings.
  const required = event.registration_form
    ? event.registration_form.questions.filter((question) => question.setting === "REQUIRED").map((question) => (question.kind === "BUILT_IN" ? (DETAIL_NAMES[question.id] ?? question.id) : question.prompt))
    : event.registration_mode === "DETAILED"
      ? Object.entries(event.holder_fields).filter(([, v]) => v === "REQUIRED").map(([k]) => DETAIL_NAMES[k] ?? k)
      : [];

  const issue = useMutation({
    mutationFn: () => issueBatch(orgId, event.id, { ticket_type_id: typeId, quantity: count, price_amount: shownPrice.trim() || "0" }, key),
    onSuccess: ({ batch, replayed }) => {
      void queryClient.invalidateQueries({ queryKey: batchQk.all(orgId, event.id) });
      void queryClient.invalidateQueries({ queryKey: registrationQk.all(orgId, event.id) });
      setKey(newIdempotencyKey());
      if (replayed) toast.info("Already printed", { body: `Batch ${batch.number} was made before. Nothing changed.` });
      else toast.success(`Batch ${batch.number} ready`, { body: `${formatNumber(batch.quantity)} tickets set aside. Print them from the batch.` });
      onDone(batch.id);
    },
    onError: (error) => {
      // A refusal (4xx) is final: the next press is a new request. Otherwise the same key goes again.
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) setKey(newIdempotencyKey());
      if (error instanceof ApiError && error.code === "holder_details_required") {
        setFailure(
          <>
            {describeApiError(error, "batch")} <TextLink onClick={onOrders}>Issue tickets</TextLink>
          </>,
        );
        return;
      }
      setFailure(describeApiError(error, "batch"));
    },
  });

  function submit() {
    const next = {
      type: typeId ? undefined : "Choose a ticket type.",
      quantity: /^[1-9]\d*$/.test(quantity.trim()) && count <= MAX_TICKETS_PER_BATCH ? undefined : `Enter a whole number from 1 to ${MAX_TICKETS_PER_BATCH}.`,
      price: !shownPrice.trim() || PRICE_PATTERN.test(shownPrice.trim()) ? undefined : "Enter an amount like 500 or 500.50, or leave it empty for free.",
    };
    setErrors(next);
    if (next.type || next.quantity || next.price) return;
    setFailure(null);
    issue.mutate();
  }

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-0.5">
          <h1 className="type-h1 m-0 text-text">Print a batch</h1>
          <p className="type-body m-0 text-text-soft">Paper tickets for {event.name}, to sell or hand out anywhere.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" type="button" onClick={() => onDone()}>
            Cancel
          </Button>
          <Button type="button" onClick={submit} loading={issue.isPending} loadingLabel="Setting aside" disabled={active.length === 0 || required.length > 0}>
            <Printer className="size-4" />
            {count > 1 ? `Set aside ${formatNumber(count)} tickets` : "Set aside tickets"}
          </Button>
        </div>
      </div>

      {failure && <ErrorBanner>{failure}</ErrorBanner>}

      {required.length > 0 && (
        <ErrorBanner>
          Each attendee has to answer {required.length === 1 ? "this" : "these"}: {required.join("; ")}. So blank tickets can&apos;t be printed. Issue tickets to each guest, then print them from their order.{" "}
          <TextLink onClick={onOrders}>Issue tickets</TextLink>
        </ErrorBanner>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:gap-8">
        <aside className="flex flex-col gap-3 lg:sticky lg:top-6">
          <Card>
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <IconTile tone="accent" size="lg">
                  <Ticket />
                </IconTile>
                <p className="type-h3 m-0 text-text">{count > 0 ? `${formatNumber(count)} ${count === 1 ? "ticket" : "tickets"}` : "No tickets yet"}</p>
              </div>
              <div className="flex flex-col gap-2 border-t border-border pt-4">
                <SummaryLine icon={<CalendarDays />} value={event.starts_at ? formatMomentShort(event.starts_at, event.timezone) : ""} empty="No date yet" />
                <SummaryLine icon={<Ticket />} value={type?.name ?? ""} empty="Pick a ticket type" />
                <SummaryLine icon={<Wallet />} value={type ? `${formatPrice(shownPrice.trim() || "0", currency)} each, printed on the ticket` : ""} empty="No face value yet" />
              </div>
            </div>
          </Card>
          <p className="type-body-sm m-0 px-1 text-text-faint">
            The places are taken from the event now. Unsold tickets can be returned later to free them again.
          </p>
        </aside>

        <section className="flex flex-col gap-3">
          <Card>
            {ticketTypes.isPending ? (
              <Skeleton shape="block" height={160} />
            ) : ticketTypes.isError ? (
              <EmptyState size="sm" tone="danger" title="We couldn't load the ticket types" description={describeApiError(ticketTypes.error, "ticket type")} />
            ) : active.length === 0 ? (
              <EmptyState size="sm" title="No ticket types switched on" description="Switch one on under Ticket types first." />
            ) : (
              <div className="flex flex-col gap-4">
                <Field label="Ticket type" htmlFor="bf-type" required error={errors.type}>
                  <Select
                    id="bf-type"
                    value={typeId}
                    placeholder="Choose a ticket type"
                    onValueChange={(v) => {
                      setTypeId(v);
                      setPrice(null);
                      setErrors((e) => ({ ...e, type: undefined }));
                    }}
                    options={active.map((t) => ({ value: t.id, label: `${t.name} · ${formatPrice(t.effective_price, t.currency)} now` }))}
                  />
                </Field>
                <Field label="How many" htmlFor="bf-quantity" required error={errors.quantity} hint={`Up to ${MAX_TICKETS_PER_BATCH} in one batch.`}>
                  <InputGroup
                    id="bf-quantity"
                    inputMode="numeric"
                    groupClassName="sm:max-w-[240px]"
                    value={quantity}
                    error={!!errors.quantity}
                    suffix={<InputAddon variant="suffix">tickets</InputAddon>}
                    onChange={(e) => {
                      setQuantity(e.target.value.replace(/[^\d]/g, ""));
                      setErrors((x) => ({ ...x, quantity: undefined }));
                    }}
                    autoComplete="off"
                  />
                </Field>
                <Field
                  label="Face value"
                  htmlFor="bf-price"
                  error={errors.price}
                  hint="Printed on each ticket and kept for reprints, whatever the online price does later. Empty or 0 means free."
                >
                  <InputGroup
                    id="bf-price"
                    inputMode="decimal"
                    groupClassName="sm:max-w-[240px]"
                    value={shownPrice}
                    error={!!errors.price}
                    disabled={!type}
                    placeholder="Free"
                    suffix={<InputAddon variant="suffix">{currency}</InputAddon>}
                    onChange={(e) => {
                      setPrice(e.target.value.replace(/[^\d.]/g, ""));
                      setErrors((x) => ({ ...x, price: undefined }));
                    }}
                    autoComplete="off"
                  />
                </Field>
              </div>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}
