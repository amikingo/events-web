/** The wording of an organizer application's fixed answers, shared by the sign-up form and the review screen. */
import type { EventsRun, OrganizerType, SocialLinks, TypicalAttendance } from "@/lib/api/organizer-applications";
import { CATEGORIES } from "@/mocks/marketplace/reference";

export const ORGANIZER_TYPES: { value: OrganizerType; label: string; hint: string }[] = [
  { value: "INDIVIDUAL", label: "Individual", hint: "You run events yourself" },
  { value: "EVENT_COMPANY", label: "Event company", hint: "A business that runs events" },
  { value: "NGO", label: "NGO", hint: "A non-profit or association" },
  { value: "UNIVERSITY_CLUB", label: "University club", hint: "A student group" },
  { value: "OTHER", label: "Other", hint: "Anything else" },
];

export const EVENTS_RUN: { value: EventsRun; label: string }[] = [
  { value: "NONE", label: "None yet" },
  { value: "FROM_1_TO_5", label: "1 to 5" },
  { value: "FROM_6_TO_20", label: "6 to 20" },
  { value: "OVER_20", label: "More than 20" },
];

export const ATTENDANCE: { value: TypicalAttendance; label: string }[] = [
  { value: "UNDER_100", label: "Under 100 people" },
  { value: "FROM_100_TO_500", label: "100 to 500 people" },
  { value: "FROM_500_TO_2000", label: "500 to 2,000 people" },
  { value: "OVER_2000", label: "More than 2,000 people" },
];

export const SOCIAL_FIELDS: { key: keyof SocialLinks; label: string; placeholder: string }[] = [
  { key: "website", label: "Website", placeholder: "selamevents.com" },
  { key: "facebook", label: "Facebook", placeholder: "facebook.com/selamevents" },
  { key: "instagram", label: "Instagram", placeholder: "@selamevents" },
  { key: "telegram", label: "Telegram", placeholder: "@selamevents" },
  { key: "tiktok", label: "TikTok", placeholder: "@selamevents" },
];

export const labelOf = <T extends string>(options: { value: T; label: string }[], value: T): string => options.find((o) => o.value === value)?.label ?? value;

export const categoryName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id;

/** The business licence: what the server accepts (it checks the contents too). */
export const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

export const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * What an applicant agrees to. Plain statements, not legal text: have them reviewed, and change the version whenever
 * the wording changes, because each application records the version it accepted.
 */
export const TERMS_VERSION = "2026-12";
export const TERMS = [
  "The details in this application are true.",
  "I'll run events lawfully and describe them honestly to people who buy tickets.",
  "I'll refund buyers when an event is cancelled, or changed so much that they can't attend.",
  "The platform may refuse this application, or switch off the organization if these aren't kept.",
];
