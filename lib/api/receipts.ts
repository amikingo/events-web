/**
 * The receipt behind the link in the order confirmation SMS (`/r/{reference}?k={key}`). No sign-in.
 *
 *   GET /v1/public/receipts/:reference   header X-Receipt-Key; a wrong key, or an order never completed, is 404
 *
 * Read only. It carries the tickets, so whoever has the link can use them; a code only while its ticket is usable.
 */
import { apiRequest } from "@/lib/api-client";
import type { OrderStatus, PublicOrder } from "@/lib/api/orders";

export interface Receipt {
  reference: string;
  status: OrderStatus;
  total_amount: string;
  currency: string;
  ordered_at: string;
  /** null for a free order. */
  paid_at: string | null;
  /** null for a free order. `test`: paid with a test key, so no money moved. */
  payment: { provider: "CHECHE_PAY"; transaction_id: string | null; test: boolean } | null;
  /** Already masked by the API. */
  buyer_mobile: string | null;
  organization: { name: string; slug: string };
  event: { name: string; slug: string; starts_at: string | null; timezone: string; venue: { name: string; city: string | null } | null };
  items: { ticket_type: string; unit_amount: string; quantity: number; amount: string }[];
  ticket_count: number;
  cancelled_count: number;
  /** As on the order page. Absent from a server that doesn't send tickets yet. */
  tickets?: PublicOrder["tickets"];
}

export function getReceipt(reference: string, key: string, signal?: AbortSignal): Promise<Receipt> {
  return apiRequest<Receipt>(`/v1/public/receipts/${encodeURIComponent(reference)}`, { headers: { "X-Receipt-Key": key }, signal });
}
