/**
 * Attendee registration forms (2 December 2026). Under the Events permission (view to read; create, update, delete).
 *
 *   GET | PUT  /v1/organizations/:org/events/:eventId/registration-form          the event's own copy
 *   GET | POST /v1/organizations/:org/registration-forms                         saved forms (and the platform starters)
 *   GET        /v1/organizations/:org/registration-forms/suggestion?category=…  the default, else the starter, else none
 *   GET | PATCH | DELETE /v1/organizations/:org/registration-forms/:formId
 *   POST       /v1/organizations/:org/registration-forms/:formId/copy
 *   GET        /v1/organizations/:org/registration-form-defaults
 *   PUT | DELETE /v1/organizations/:org/registration-form-defaults/:categoryKey   one default per category
 *
 * Applying a form always copies it into the event: editing a saved form or a default later never changes an event.
 */
import { apiRequest } from "@/lib/api-client";
import type { HolderFieldSetting } from "@/lib/api/events";

export type QuestionSetting = HolderFieldSetting;
export type BuiltInKey = "name" | "mobile" | "email" | "affiliation" | "country";

export type BuiltInQuestion = { id: BuiltInKey; kind: "BUILT_IN"; setting: QuestionSetting };
export type TextQuestion = { id: string; kind: "TEXT"; prompt: string; setting: QuestionSetting };
export type ChoiceQuestion = { id: string; kind: "CHOICE"; prompt: string; options: { id: string; label: string }[]; setting: QuestionSetting };
export type FormQuestion = BuiltInQuestion | TextQuestion | ChoiceQuestion;

export type FormSource = { kind: "STARTER" | "SAVED" | "BLANK"; id: string | null; name: string | null };
export interface RegistrationForm {
  version: 1;
  source: FormSource;
  questions: FormQuestion[];
}

/** What the API takes: new questions and options without ids (the server gives them). */
export type FormInputQuestion =
  | BuiltInQuestion
  | { id?: string; kind: "TEXT"; prompt: string; setting: QuestionSetting }
  | { id?: string; kind: "CHOICE"; prompt: string; options: { id?: string; label: string }[]; setting: QuestionSetting };
export interface FormInput {
  source?: { kind: FormSource["kind"]; id?: string | null; name?: string | null };
  questions: FormInputQuestion[];
}

export interface SavedForm {
  id: string;
  name: string;
  form: RegistrationForm;
  /** The category keys this form is the default for. */
  default_for: string[];
  created_at: string;
  updated_at: string;
}
export interface Starter {
  key: string;
  name: string;
  form: RegistrationForm;
}
export interface FormLibrary {
  forms: SavedForm[];
  starters: Starter[];
}
export interface FormSuggestion {
  category_key: string | null;
  source: "DEFAULT" | "STARTER" | "NONE";
  form: RegistrationForm | null;
}
export interface FormDefault {
  category_key: string;
  form_id: string;
  form_name: string;
}

/** A ticket holder's answer as kept on the ticket, with the question's wording when answered. Staff only. */
export interface FormAnswer {
  question_id: string;
  kind: "TEXT" | "CHOICE";
  prompt: string;
  value: string;
  option_id: string | null;
}

const base = (organizationId: string) => `/v1/organizations/${organizationId}`;

export function getEventForm(organizationId: string, eventId: string, signal?: AbortSignal): Promise<{ form: RegistrationForm; saved: boolean }> {
  return apiRequest(`${base(organizationId)}/events/${eventId}/registration-form`, { signal });
}

export function saveEventForm(organizationId: string, eventId: string, form: FormInput): Promise<{ form: RegistrationForm; saved: boolean }> {
  return apiRequest(`${base(organizationId)}/events/${eventId}/registration-form`, { method: "PUT", body: { form } });
}

export function listForms(organizationId: string, signal?: AbortSignal): Promise<FormLibrary> {
  return apiRequest(`${base(organizationId)}/registration-forms`, { signal });
}

export function getForm(organizationId: string, formId: string, signal?: AbortSignal): Promise<SavedForm> {
  return apiRequest(`${base(organizationId)}/registration-forms/${formId}`, { signal });
}

export function createForm(organizationId: string, name: string, form: FormInput): Promise<SavedForm> {
  return apiRequest(`${base(organizationId)}/registration-forms`, { method: "POST", body: { name, form } });
}

export function updateForm(organizationId: string, formId: string, changes: { name?: string; form?: FormInput }): Promise<SavedForm> {
  return apiRequest(`${base(organizationId)}/registration-forms/${formId}`, { method: "PATCH", body: changes });
}

export function copyForm(organizationId: string, formId: string, name?: string): Promise<SavedForm> {
  return apiRequest(`${base(organizationId)}/registration-forms/${formId}/copy`, { method: "POST", body: name ? { name } : {} });
}

export function deleteForm(organizationId: string, formId: string): Promise<null> {
  return apiRequest(`${base(organizationId)}/registration-forms/${formId}`, { method: "DELETE" });
}

export function suggestForm(organizationId: string, category: string, signal?: AbortSignal): Promise<FormSuggestion> {
  return apiRequest(`${base(organizationId)}/registration-forms/suggestion?category=${encodeURIComponent(category)}`, { signal });
}

export function listFormDefaults(organizationId: string, signal?: AbortSignal): Promise<FormDefault[]> {
  return apiRequest(`${base(organizationId)}/registration-form-defaults`, { signal });
}

export function setFormDefault(organizationId: string, categoryKey: string, formId: string): Promise<FormDefault> {
  return apiRequest(`${base(organizationId)}/registration-form-defaults/${categoryKey}`, { method: "PUT", body: { form_id: formId } });
}

export function clearFormDefault(organizationId: string, categoryKey: string): Promise<null> {
  return apiRequest(`${base(organizationId)}/registration-form-defaults/${categoryKey}`, { method: "DELETE" });
}
