import type { FormInput, FormQuestion, RegistrationForm } from "@/lib/api/registration-forms";

/**
 * Attendee registration forms on the website (2 December 2026): the helpers the builder, checkout and staff forms share.
 * The API checks everything again; these only keep the forms honest before sending.
 */

export const BUILT_IN_LABELS = { name: "Name", mobile: "Mobile number", email: "Email", affiliation: "Organization or affiliation", country: "Country" } as const;
const BUILT_IN_ORDER = ["name", "mobile", "email", "affiliation", "country"] as const;

/** A question as an attendee form shows it: the public page's shape (`key`), and the staff form turned into it. */
export interface AttendeeQuestion {
  key: string;
  kind: "BUILT_IN" | "TEXT" | "CHOICE";
  prompt: string | null;
  setting: "REQUIRED" | "OPTIONAL" | "HIDDEN";
  options: { key: string; label: string }[] | null;
}

export const questionLabel = (question: FormQuestion): string => (question.kind === "BUILT_IN" ? BUILT_IN_LABELS[question.id] : question.prompt);

/** A form that asks nothing: today's quick checkout. */
export function blankForm(): RegistrationForm {
  return { version: 1, source: { kind: "BLANK", id: null, name: null }, questions: BUILT_IN_ORDER.map((id) => ({ id, kind: "BUILT_IN", setting: "HIDDEN" })) };
}

/** The visible questions, in order, as an attendee form shows them. */
export function attendeeQuestions(form: RegistrationForm | null | undefined): AttendeeQuestion[] {
  if (!form) return [];
  return form.questions
    .filter((question) => question.setting !== "HIDDEN")
    .map((question) => ({
      key: question.id,
      kind: question.kind,
      prompt: question.kind === "BUILT_IN" ? null : question.prompt,
      setting: question.setting,
      options: question.kind === "CHOICE" ? question.options.map((option) => ({ key: option.id, label: option.label })) : null,
    }));
}

/** Whether each ticket holder is asked anything (else the quick checkout, no holders). */
export const asksAttendees = (form: RegistrationForm | null | undefined) => attendeeQuestions(form).length > 0;

/** The form as the API takes it. Ids the server gave are kept; local ones ("new-…") are left out so the server gives them. */
export function toFormInput(form: RegistrationForm): FormInput {
  const keep = (id: string) => (id.startsWith("new-") ? undefined : id);
  return {
    source: { kind: form.source.kind, id: form.source.id, name: form.source.name },
    questions: form.questions.map((question) => {
      if (question.kind === "BUILT_IN") return question;
      if (question.kind === "TEXT") return { id: keep(question.id), kind: "TEXT", prompt: question.prompt.trim(), setting: question.setting };
      return {
        id: keep(question.id),
        kind: "CHOICE",
        prompt: question.prompt.trim(),
        setting: question.setting,
        options: question.options.map((option) => ({ id: keep(option.id), label: option.label.trim() })),
      };
    }),
  };
}

/** A copy to apply elsewhere: the same questions with fresh local ids (a saved form's ids stay with that form). */
export function freshCopy(form: RegistrationForm, source: RegistrationForm["source"]): RegistrationForm {
  return {
    version: 1,
    source,
    questions: form.questions.map((question) =>
      question.kind === "BUILT_IN"
        ? { ...question }
        : question.kind === "TEXT"
          ? { ...question, id: localId() }
          : { ...question, id: localId(), options: question.options.map((option) => ({ ...option, id: localId() })) },
    ),
  };
}

let counter = 0;
/** A local id for a question or option the server hasn't seen yet. */
export const localId = () => `new-${Date.now().toString(36)}-${(counter += 1)}`;

/** The problems the builder can see before saving (the API says the same). Empty when the form can be saved. */
export function formProblems(form: RegistrationForm): string[] {
  const problems: string[] = [];
  const custom = form.questions.filter((question) => question.kind !== "BUILT_IN");
  if (custom.length > 20) problems.push("Use at most 20 questions of your own.");
  for (const question of custom) {
    if (!question.prompt.trim()) problems.push("Every question needs its wording.");
    if (question.kind === "CHOICE") {
      const labels = question.options.map((option) => option.label.trim().toLowerCase());
      if (labels.length < 2) problems.push(`“${question.prompt || "A multiple-choice question"}” needs at least two choices.`);
      if (labels.some((label) => !label)) problems.push(`“${question.prompt || "A multiple-choice question"}” has an empty choice.`);
      if (new Set(labels).size !== labels.length) problems.push(`“${question.prompt || "A multiple-choice question"}” has the same choice twice.`);
    }
  }
  return [...new Set(problems)];
}

/** The key categories are matched by on the API: lower case, letters and digits joined by "-". */
export function categoryKey(category: string): string {
  return category
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** "Name and affiliation required · job title optional", or "No attendee questions". */
export function formSummary(form: RegistrationForm | null | undefined): string {
  if (!form) return "No attendee questions";
  const words = (setting: string) => form.questions.filter((question) => question.setting === setting).map((question) => questionLabel(question).toLowerCase());
  const join = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
  const required = words("REQUIRED");
  const optional = words("OPTIONAL");
  const parts = [required.length ? `${join(required)} required` : "", optional.length ? `${join(optional)} optional` : ""].filter(Boolean);
  const text = parts.join(" · ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "No attendee questions";
}
