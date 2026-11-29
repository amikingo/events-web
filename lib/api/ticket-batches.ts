/**
 * Printed ticket batches: some of an event's places set aside as paper tickets of one ticket type, at one face value,
 * printed and handed out anywhere. Module REGISTRATIONS (Guests).
 *
 *   POST /v1/organizations/:organizationId/events/:eventId/ticket-batches                    Guests › create; Idempotency-Key required
 *   GET  /v1/organizations/:organizationId/events/:eventId/ticket-batches                    Guests › view; counts, no codes
 *   GET  /v1/organizations/:organizationId/events/:eventId/ticket-batches/:batchId           Guests › view; counts, no codes
 *   GET  /v1/organizations/:organizationId/events/:eventId/ticket-batches/:batchId/print     Guests › create; the codes
 *   POST /v1/organizations/:organizationId/events/:eventId/ticket-batches/:batchId/returns   Guests › update; { codes }
 *
 * A printed ticket is an ordinary ticket without an order: no buyer, receipt, SMS or payment. Printing (and reprinting)
 * only reads, so it never takes a place. Each QR holds its ticket's code and nothing else.
 */
import { apiPage, apiRequest, apiRequestWithStatus, clampPageSize } from "@/lib/api-client";
import type { Paginated } from "@/lib/api-client";
import type { TicketDesign as ApiTicketDesign } from "@/lib/api/ticket-designs";

/** Most tickets one batch may hold, and most codes one return may carry. */
export const MAX_TICKETS_PER_BATCH = 500;
export const MAX_CODES_PER_RETURN = 500;

/** `outstanding` is sent too; the screens show issued, returned and scanned only. */
export interface BatchCounts {
  issued: number;
  returned: number;
  scanned: number;
  outstanding: number;
}

export interface TicketBatch {
  id: string;
  event_id: string;
  /** 1, 2, 3… per event ("Batch 3"). */
  number: number;
  ticket_type: { id: string; code: string; name: string };
  /** The face value printed on every ticket of the batch, fixed when it was issued. */
  price: { amount: string; currency: string };
  quantity: number;
  issued_by: string;
  issued_at: string;
  counts: BatchCounts;
}

export interface TicketBatchInput {
  ticket_type_id: string;
  quantity: number;
  /** A decimal string ("500", "0" for free). Left out: the ticket type's price right now. */
  price_amount?: string;
}

/** AVAILABLE: valid at the door. ADMITTED: used. RETURNED: given back unsold. CANCELLED: voided with the event. */
export type BatchTicketState = "AVAILABLE" | "ADMITTED" | "RETURNED" | "CANCELLED";

export interface TicketBatchPrint {
  batch: TicketBatch;
  event: {
    name: string;
    starts_at: string | null;
    ends_at: string | null;
    doors_open_at: string | null;
    timezone: string;
    venue: { name: string; city: string | null } | null;
    organization: { name: string };
  };
  design: ApiTicketDesign | null;
  /** Every ticket in print order. */
  tickets: { code: string; position: number; state: BatchTicketState }[];
}

export type BatchReturnOutcome = "RETURNED" | "ALREADY_RETURNED" | "ALREADY_ADMITTED" | "NOT_RETURNABLE" | "NOT_IN_BATCH";

export interface BatchReturnResult {
  results: { code: string; outcome: BatchReturnOutcome }[];
  batch: TicketBatch;
}

const base = (organizationId: string, eventId: string) => `/v1/organizations/${organizationId}/events/${eventId}/ticket-batches`;

/** 201 is a new batch; 200 the same request again (same key and body): the original batch. */
export async function issueBatch(organizationId: string, eventId: string, input: TicketBatchInput, idempotencyKey: string): Promise<{ batch: TicketBatch; replayed: boolean }> {
  const { data, status } = await apiRequestWithStatus<TicketBatch>(base(organizationId, eventId), {
    method: "POST",
    body: input,
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return { batch: data, replayed: status === 200 };
}

export function listBatches(organizationId: string, eventId: string, params: { page: number; pageSize: number }, signal?: AbortSignal): Promise<Paginated<TicketBatch>> {
  return apiPage<TicketBatch>(base(organizationId, eventId), { page: params.page, pageSize: clampPageSize(params.pageSize), signal });
}

export function getBatch(organizationId: string, eventId: string, batchId: string, signal?: AbortSignal): Promise<TicketBatch> {
  return apiRequest<TicketBatch>(`${base(organizationId, eventId)}/${batchId}`, { signal });
}

/** The codes, for printing or reprinting. Reading takes no place. */
export function getBatchPrint(organizationId: string, eventId: string, batchId: string, signal?: AbortSignal): Promise<TicketBatchPrint> {
  return apiRequest<TicketBatchPrint>(`${base(organizationId, eventId)}/${batchId}/print`, { signal });
}

/** Unsold codes given back; each gets its own outcome, and retrying is harmless. */
export function returnBatchCodes(organizationId: string, eventId: string, batchId: string, codes: string[]): Promise<BatchReturnResult> {
  return apiRequest<BatchReturnResult>(`${base(organizationId, eventId)}/${batchId}/returns`, { method: "POST", body: { codes } });
}
