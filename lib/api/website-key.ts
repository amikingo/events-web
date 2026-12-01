/**
 * The key an organizer gives their own website (ORGANIZATIONS update on the organizer; Owners by default).
 *
 *   GET    /v1/organizations/:organizationId/website-key   the key in use, or null (never the key itself)
 *   POST   /v1/organizations/:organizationId/website-key   { events?, registration_totals?, check_in_totals? }
 *                                                          answers with website_key, this once only
 *   PATCH  /v1/organizations/:organizationId/website-key   change what is shared
 *   DELETE /v1/organizations/:organizationId/website-key   cancel it
 *
 * A new key is shown on screen until the person closes it, and is never cached or logged.
 */
import { apiRequest } from "@/lib/api-client";

export interface WebsiteSharing {
  events: boolean;
  registration_totals: boolean;
  check_in_totals: boolean;
}

export interface WebsiteKey {
  id: string;
  key_last4: string;
  sharing: WebsiteSharing;
  /** When a website last read with it (to the minute); null if never. */
  last_read_at: string | null;
  created_at: string;
}

export type NewWebsiteKey = WebsiteKey & { website_key: string };

const path = (organizationId: string) => `/v1/organizations/${organizationId}/website-key`;

export function getWebsiteKey(organizationId: string, signal?: AbortSignal): Promise<WebsiteKey | null> {
  return apiRequest<WebsiteKey | null>(path(organizationId), { signal });
}

export function createWebsiteKey(organizationId: string, sharing: WebsiteSharing): Promise<NewWebsiteKey> {
  return apiRequest<NewWebsiteKey>(path(organizationId), { method: "POST", body: sharing });
}

export function updateWebsiteKey(organizationId: string, changes: Partial<WebsiteSharing>): Promise<WebsiteKey> {
  return apiRequest<WebsiteKey>(path(organizationId), { method: "PATCH", body: changes });
}

export function cancelWebsiteKey(organizationId: string): Promise<unknown> {
  return apiRequest<unknown>(path(organizationId), { method: "DELETE" });
}
