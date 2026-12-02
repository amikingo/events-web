"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
import { RadioGroup, RadioItem } from "@/components/ui/radio-group";
import { TextLink } from "@/components/ui/text-link";
import type { HolderFields } from "@/lib/api/events";
import { settingFor } from "@/lib/checkout";
import type { HolderDraft, HolderErrors, HolderKey } from "@/lib/checkout";
import type { AttendeeQuestion } from "@/lib/registration-form";

/** Countries guests most often come from first; names from the browser, in English. Saved as the two-letter code. */
const COUNTRY_CODES = ["ET", "KE", "DJ", "ER", "SO", "SD", "SS", "UG", "TZ", "RW", "NG", "GH", "ZA", "EG", "AE", "SA", "TR", "IN", "CN", "GB", "DE", "FR", "IT", "NL", "SE", "US", "CA", "AU"];
const regionName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

interface HolderCardProps {
  /** 0-based; the card is "Guest 1" unless `heading` says otherwise. */
  index: number;
  ticketTypeName: string;
  /** Who the card is for, in the buyer's words: "Your details" (one ticket), "You" (the buyer's own), "Guest 2". */
  heading?: string;
  fields: HolderFields;
  /**
   * The visible questions in the order the organizer set (2 December 2026): built-in details and the event's own short
   * text and multiple-choice questions. Left out, the built-in details in their usual order.
   */
  questions?: AttendeeQuestion[];
  value: HolderDraft;
  errors?: HolderErrors;
  onChange: (key: HolderKey, value: string) => void;
  /** An answer to one of the event's own questions (question key → text, or the chosen option's key). */
  onAnswer?: (questionKey: string, value: string) => void;
  /** Kept for callers: questions now always show one per row, in the organizer's order. */
  stacked?: boolean;
  /** Optional details (mobile, email, organization, country) fold behind one "Add …" link, to keep the form short. */
  collapseOptional?: boolean;
  /** The buyer's mobile, already typed above: an empty Mobile here uses it (ticket 1 is usually the buyer). */
  phoneFallback?: string;
  /** Ticket 1 on a public Detailed event: the buyer's own mobile field takes the place of the guest's Mobile. */
  buyerPhone?: ReactNode;
}

/** How the folded details read in the "Add …" link. */
const MORE_WORDS: Partial<Record<HolderKey, string>> = { phone: "mobile", email: "email", affiliation: "organization", country: "country" };
/** The built-in question → the draft key it fills. */
const KEY_OF = { mobile: "phone", email: "email", affiliation: "affiliation", country: "country" } as const;

/** The built-in details in their usual order, for an event without a form of its own. */
function defaultQuestions(fields: HolderFields): AttendeeQuestion[] {
  return (["name", "mobile", "email", "affiliation", "country"] as const)
    .filter((key) => fields[key] !== "HIDDEN")
    .map((key) => ({ key, kind: "BUILT_IN" as const, prompt: null, setting: fields[key], options: null }));
}

/**
 * One ticket's guest: who it's for ("You", "Guest 2") with the ticket type as a tag, then what the event asks each
 * guest, in the organizer's order.
 * Required ones are marked, optional ones say so, hidden ones aren't shown. Used by the public checkout and staff
 * "Issue tickets".
 */
export function HolderCard({
  index,
  ticketTypeName,
  heading: title,
  fields,
  questions,
  value,
  errors = {},
  onChange,
  onAnswer,
  collapseOptional = false,
  phoneFallback,
  buyerPhone,
}: HolderCardProps) {
  const [more, setMore] = useState(false);
  const asked = questions ?? defaultQuestions(fields);
  // Folded: an optional detail nobody has typed into and that has no error. Required ones always show.
  const folded = (key: HolderKey) => collapseOptional && !more && settingFor(fields, key) === "OPTIONAL" && !value[key] && !errors[key];
  const foldedKeys = (Object.keys(MORE_WORDS) as HolderKey[]).filter((key) => settingFor(fields, key) !== "HIDDEN" && folded(key));
  const join = (words: string[]) => (words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`);
  const id = (key: string) => `holder-${index}-${key}`;
  const required = (key: HolderKey) => settingFor(fields, key) === "REQUIRED";
  const hint = (key: HolderKey) => (required(key) ? undefined : "Optional.");
  const name = title ?? `Guest ${index + 1}`;
  // Who it's for, with the ticket type as a small tag beside it.
  const heading = (
    <div className="flex flex-wrap items-center gap-2">
      <p className="type-body m-0 font-semibold text-text">{name}</p>
      <Pill tone="neutral" size="sm">
        {ticketTypeName}
      </Pill>
    </div>
  );

  if (asked.length === 0) {
    return (
      <section aria-label={`${name}, ${ticketTypeName}`} className="flex flex-col gap-1 rounded-md border border-border bg-surface-2 px-4 py-3">
        {heading}
        <p className="type-body-sm m-0 text-text-soft">This event doesn&apos;t ask for guests&apos; names: the ticket is unnamed.</p>
      </section>
    );
  }

  function render(question: AttendeeQuestion): ReactNode {
    if (question.kind === "BUILT_IN") {
      if (question.key === "name") {
        return (
          <div key="name" className="grid grid-cols-2 gap-3">
            <Field label="First name" htmlFor={id("firstName")} required={required("firstName")} error={errors.firstName} hint={hint("firstName")}>
              <Input id={id("firstName")} autoComplete="off" value={value.firstName} error={!!errors.firstName} onChange={(e) => onChange("firstName", e.target.value)} />
            </Field>
            <Field label="Last name" htmlFor={id("lastName")} error={errors.lastName}>
              <Input id={id("lastName")} autoComplete="off" value={value.lastName} error={!!errors.lastName} onChange={(e) => onChange("lastName", e.target.value)} />
            </Field>
          </div>
        );
      }
      const key = KEY_OF[question.key as keyof typeof KEY_OF];
      if (!key) return null;
      if (key === "phone") {
        if (buyerPhone) return <div key="phone">{buyerPhone}</div>;
        if (folded("phone")) return null;
        return (
          <Field key="phone" label="Mobile" htmlFor={id("phone")} required={required("phone") && !phoneFallback} error={errors.phone} hint={phoneFallback ? `Leave it empty to use ${phoneFallback}.` : hint("phone")}>
            <Input id={id("phone")} type="tel" inputMode="tel" autoComplete="off" placeholder="0911 234 567" value={value.phone} error={!!errors.phone} onChange={(e) => onChange("phone", e.target.value)} />
          </Field>
        );
      }
      if (folded(key)) return null;
      if (key === "email") {
        return (
          <Field key="email" label="Email" htmlFor={id("email")} required={required("email")} error={errors.email} hint={hint("email")}>
            <Input id={id("email")} type="email" autoComplete="off" placeholder="name@company.com" value={value.email} error={!!errors.email} onChange={(e) => onChange("email", e.target.value)} />
          </Field>
        );
      }
      if (key === "affiliation") {
        return (
          <Field key="affiliation" label="Organization or affiliation" htmlFor={id("affiliation")} required={required("affiliation")} error={errors.affiliation} hint={hint("affiliation")}>
            <Input id={id("affiliation")} autoComplete="off" value={value.affiliation} error={!!errors.affiliation} onChange={(e) => onChange("affiliation", e.target.value)} />
          </Field>
        );
      }
      return (
        <Field key="country" label="Country" htmlFor={id("country")} required={required("country")} error={errors.country} hint={required("country") ? "Type to search." : "Optional. Type to search."}>
          <Combobox
            id={id("country")}
            options={COUNTRY_CODES.map((code) => ({ value: code, label: regionName(code) }))}
            value={value.country}
            onValueChange={(v) => onChange("country", v)}
            placeholder="Search countries"
            emptyText="No country by that name"
            error={!!errors.country}
          />
        </Field>
      );
    }

    // The event's own questions.
    const answer = value.answers?.[question.key] ?? "";
    const error = errors.answers?.[question.key];
    const isRequired = question.setting === "REQUIRED";
    if (question.kind === "TEXT") {
      return (
        <Field key={question.key} label={question.prompt ?? ""} htmlFor={id(question.key)} required={isRequired} error={error} hint={isRequired ? undefined : "Optional."}>
          <Input id={id(question.key)} autoComplete="off" maxLength={500} value={answer} error={!!error} onChange={(e) => onAnswer?.(question.key, e.target.value)} />
        </Field>
      );
    }
    return (
      <Field key={question.key} label={question.prompt ?? ""} required={isRequired} error={error} hint={isRequired ? undefined : "Optional."}>
        <RadioGroup aria-label={question.prompt ?? undefined} value={answer} onValueChange={(v) => onAnswer?.(question.key, v)}>
          {(question.options ?? []).map((option) => (
            <RadioItem key={option.key} value={option.key} label={option.label} />
          ))}
        </RadioGroup>
      </Field>
    );
  }

  return (
    <section aria-label={`${name}, ${ticketTypeName}`} className="flex flex-col gap-4 rounded-md border border-border p-4">
      {heading}
      {asked.map(render)}
      {foldedKeys.length > 0 && (
        <div>
          <TextLink onClick={() => setMore(true)}>+ Add {join(foldedKeys.map((k) => MORE_WORDS[k]!))}</TextLink>
        </div>
      )}
    </section>
  );
}
