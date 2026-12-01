/**
 * Organizer onboarding (events-api docs/organizer-applications.md).
 *
 *   GET  /v1/customer/organizer-application                        your newest application, or null (Cheche account)
 *   PUT  /v1/customer/organizer-application/document               the business licence, before applying
 *   GET  /v1/platform/organizer-applications/:applicationId/document  platform staff: download it
 *   POST /v1/customer/organizer-application                        apply
 *   GET  /v1/platform/organizer-applications                       platform staff: list
 *   GET  /v1/platform/organizer-applications/:applicationId        one in full
 *   POST /v1/platform/organizer-applications/:applicationId/approve   creates the organization and its Owner
 *   POST /v1/platform/organizer-applications/:applicationId/reject    with a reason
 */
import { apiDownload, apiPage, apiRequest, clampPageSize } from "@/lib/api-client";
import type { Paginated } from "@/lib/api-client";

export type OrganizerType = "INDIVIDUAL" | "EVENT_COMPANY" | "NGO" | "UNIVERSITY_CLUB" | "OTHER";
export type EventsRun = "NONE" | "FROM_1_TO_5" | "FROM_6_TO_20" | "OVER_20";
export type TypicalAttendance = "UNDER_100" | "FROM_100_TO_500" | "FROM_500_TO_2000" | "OVER_2000";
export type ApplicationStatus = "PENDING" | "APPROVED" | "REJECTED";
export type SocialLinks = Partial<Record<"website" | "facebook" | "instagram" | "telegram" | "tiktok", string>>;

export interface Payout {
  bank_name: string;
  account_name: string;
  account_number: string;
}

export interface OrganizerApplicationInput {
  email: string | null;
  organization_name: string;
  organizer_type: OrganizerType;
  description: string | null;
  social_links: SocialLinks;
  trade_license_number: string | null;
  tin: string | null;
  city: string;
  address: string | null;
  /** The contact person's role, e.g. Founder. */
  contact_role: string | null;
  events_run: EventsRun;
  typical_attendance: TypicalAttendance;
  experience: string | null;
  categories: string[];
  payout?: Payout;
  /** From `uploadDocument`, when a licence was added. */
  document_id?: string;
  terms_version: string;
  accept_terms: true;
}

/** What the applicant sees. */
export interface MyApplication {
  id: string;
  organization_name: string;
  status: ApplicationStatus;
  /** The reason, when rejected. */
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface ApplicationSummary {
  id: string;
  full_name: string;
  mobile: string;
  organization_name: string;
  organizer_type: OrganizerType;
  city: string;
  status: ApplicationStatus;
  created_at: string;
  reviewed_at: string | null;
  organization_id: string | null;
}

export interface ApplicationDocument {
  file_name: string;
  content_type: string;
  size_bytes: number;
}

export interface ApplicationDetail extends ApplicationSummary, Omit<OrganizerApplicationInput, "payout" | "document_id" | "accept_terms" | "organization_name" | "organizer_type" | "city"> {
  payout: Payout | null;
  document: ApplicationDocument | null;
  terms_accepted_at: string;
  review_note: string | null;
}

const MINE = "/v1/customer/organizer-application";
const REVIEW = "/v1/platform/organizer-applications";

export function getMyApplication(signal?: AbortSignal): Promise<MyApplication | null> {
  return apiRequest<MyApplication | null>(MINE, { signal });
}

/** PDF, JPG or PNG up to 5 MB, as the only field `file`. Uploading again replaces it. */
export function uploadDocument(file: File): Promise<ApplicationDocument & { id: string }> {
  const form = new FormData();
  form.append("file", file);
  return apiRequest(`${MINE}/document`, { method: "PUT", body: form });
}

export function downloadDocument(applicationId: string): Promise<Blob> {
  return apiDownload(`${REVIEW}/${applicationId}/document`);
}

export function sendApplication(input: OrganizerApplicationInput): Promise<MyApplication> {
  return apiRequest<MyApplication>(MINE, { method: "POST", body: input });
}

export interface ApplicationListParams {
  page: number;
  pageSize: number;
  status?: ApplicationStatus;
}

export function listApplications(params: ApplicationListParams, signal?: AbortSignal): Promise<Paginated<ApplicationSummary>> {
  return apiPage<ApplicationSummary>(REVIEW, { page: params.page, pageSize: clampPageSize(params.pageSize), query: { status: params.status }, signal });
}

export function getApplication(applicationId: string, signal?: AbortSignal): Promise<ApplicationDetail> {
  return apiRequest<ApplicationDetail>(`${REVIEW}/${applicationId}`, { signal });
}

export function approveApplication(applicationId: string, slug?: string): Promise<ApplicationDetail> {
  return apiRequest<ApplicationDetail>(`${REVIEW}/${applicationId}/approve`, { method: "POST", body: slug ? { slug } : {} });
}

export function rejectApplication(applicationId: string, reason: string): Promise<ApplicationDetail> {
  return apiRequest<ApplicationDetail>(`${REVIEW}/${applicationId}/reject`, { method: "POST", body: { reason } });
}
