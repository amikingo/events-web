/**
 * The one-ticket page a ticket's QR link opens (1 December 2026). No login.
 *
 *   GET /v1/public/tickets/:code   that pass and its event; 404 for held, returned, cancelled or unknown codes
 *
 * Never the holder, buyer, price, order, payment, receipt, other tickets, or whether the ticket was used at the door.
 */
import { apiRequest } from "@/lib/api-client";
import type { EventDisplayStatus } from "@/lib/api/events";

export interface PublicTicket {
  code: string;
  ticket_type: { name: string };
  event: {
    name: string;
    slug: string;
    starts_at: string | null;
    ends_at: string | null;
    /** null: the doors open at the start. */
    doors_open_at: string | null;
    timezone: string;
    display_status: EventDisplayStatus;
    venue: { name: string; address: string | null; city: string | null } | null;
    organization: { name: string; slug: string };
  };
}

export function getPublicTicket(code: string, signal?: AbortSignal): Promise<PublicTicket> {
  return apiRequest<PublicTicket>(`/v1/public/tickets/${encodeURIComponent(code)}`, { signal });
}
