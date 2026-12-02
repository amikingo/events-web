"use client";

import { ArrowDown, ArrowUp, Eye, ListChecks, Pencil, Plus, TextCursorInput, Trash2, X } from "lucide-react";
import { useState } from "react";
import { HolderCard } from "@/components/checkout/holder-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { Switch } from "@/components/ui/switch";
import type { HolderFields } from "@/lib/api/events";
import type { FormQuestion, QuestionSetting, RegistrationForm } from "@/lib/api/registration-forms";
import { emptyHolder } from "@/lib/checkout";
import type { HolderDraft, HolderKey } from "@/lib/checkout";
import { attendeeQuestions, localId, questionLabel } from "@/lib/registration-form";

const KIND_LABEL = { BUILT_IN: "Guest detail", TEXT: "Short text", CHOICE: "Multiple choice" } as const;
const MAX_CUSTOM = 20;

/** The built-in settings, for the preview's holder card (which still reads them for its details). */
function holderFieldsOf(form: RegistrationForm): HolderFields {
  const fields: HolderFields = { name: "HIDDEN", mobile: "HIDDEN", email: "HIDDEN", affiliation: "HIDDEN", country: "HIDDEN" };
  for (const question of form.questions) if (question.kind === "BUILT_IN") fields[question.id] = question.setting;
  return fields;
}

/**
 * The attendee registration form builder (2 December 2026): every question the event can ask each ticket holder, in
 * order. Each row has "Show on form" and "Required" (Required only while shown), moves up and down, and the event's
 * own questions can be reworded, given choices or removed. Used by the event editor and the saved forms page; the
 * parent keeps the form and saves it.
 */
export function RegistrationFormBuilder({ form, onChange }: { form: RegistrationForm; onChange: (form: RegistrationForm) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const nameHidden = form.questions.some((question) => question.kind === "BUILT_IN" && question.id === "name" && question.setting === "HIDDEN");
  const customCount = form.questions.filter((question) => question.kind !== "BUILT_IN").length;

  const replace = (questions: FormQuestion[]) => onChange({ ...form, questions });
  const update = (id: string, change: (question: FormQuestion) => FormQuestion) => replace(form.questions.map((question) => (question.id === id ? change(question) : question)));

  /** Shown or hidden; hiding the name hides the other guest details too (they need a guest profile, which needs a name). */
  function setShown(question: FormQuestion, shown: boolean) {
    const setting: QuestionSetting = shown ? "OPTIONAL" : "HIDDEN";
    if (question.kind === "BUILT_IN" && question.id === "name" && !shown) {
      replace(form.questions.map((q) => (q.kind === "BUILT_IN" ? { ...q, setting: "HIDDEN" } : q)));
      return;
    }
    update(question.id, (q) => ({ ...q, setting }));
  }

  function move(index: number, by: -1 | 1) {
    const next = [...form.questions];
    const [moved] = next.splice(index, 1);
    next.splice(index + by, 0, moved!);
    replace(next);
  }

  function add(kind: "TEXT" | "CHOICE") {
    const id = localId();
    const question: FormQuestion =
      kind === "TEXT"
        ? { id, kind, prompt: "", setting: "OPTIONAL" }
        : { id, kind, prompt: "", setting: "OPTIONAL", options: [{ id: localId(), label: "" }, { id: localId(), label: "" }] };
    replace([...form.questions, question]);
    setEditing(id);
  }

  return (
    <div className="flex flex-col gap-4">
      <ol className="m-0 flex list-none flex-col rounded-md border border-border p-0">
        {form.questions.map((question, index) => {
          const shown = question.setting !== "HIDDEN";
          const locked = question.kind === "BUILT_IN" && question.id !== "name" && nameHidden;
          const label = questionLabel(question) || (question.kind === "TEXT" ? "New short-text question" : "New multiple-choice question");
          return (
            <li key={question.id} className="flex flex-col gap-3 border-t border-border px-4 py-3 first:border-t-0">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className={shown ? "type-body font-medium text-text" : "type-body text-text-soft"}>{label}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <Pill tone="neutral" size="sm">
                      {KIND_LABEL[question.kind]}
                    </Pill>
                    {question.kind === "CHOICE" && <span className="type-body-sm text-text-faint">{question.options.map((option) => option.label).filter(Boolean).join(" · ") || "No choices yet"}</span>}
                    {locked && <span className="type-body-sm text-text-faint">Needs the name to be shown.</span>}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <Switch checked={shown} disabled={locked} onCheckedChange={(on) => setShown(question, on)} label="Show on form" />
                  <Switch
                    checked={question.setting === "REQUIRED"}
                    disabled={!shown || locked}
                    onCheckedChange={(on) => update(question.id, (q) => ({ ...q, setting: on ? "REQUIRED" : "OPTIONAL" }))}
                    label="Required"
                  />
                  <span className="flex items-center gap-1">
                    <IconButton icon={<ArrowUp />} aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => move(index, -1)} />
                    <IconButton icon={<ArrowDown />} aria-label={`Move ${label} down`} disabled={index === form.questions.length - 1} onClick={() => move(index, 1)} />
                    {question.kind !== "BUILT_IN" && (
                      <>
                        <IconButton icon={editing === question.id ? <X /> : <Pencil />} aria-label={editing === question.id ? `Close ${label}` : `Edit ${label}`} onClick={() => setEditing(editing === question.id ? null : question.id)} />
                        <IconButton icon={<Trash2 />} aria-label={`Remove ${label}`} onClick={() => replace(form.questions.filter((q) => q.id !== question.id))} />
                      </>
                    )}
                  </span>
                </div>
              </div>

              {editing === question.id && question.kind !== "BUILT_IN" && (
                <div className="flex flex-col gap-3 rounded-md bg-surface-2 p-4">
                  <Field label="Question" htmlFor={`q-${question.id}`} required hint="What each guest is asked, e.g. “Which session will you attend?”">
                    <Input id={`q-${question.id}`} maxLength={200} value={question.prompt} onChange={(e) => update(question.id, (q) => ({ ...q, prompt: e.target.value }))} autoComplete="off" />
                  </Field>
                  {question.kind === "CHOICE" && (
                    <Field label="Choices" hint="At least two, each different.">
                      <div className="flex flex-col gap-2">
                        {question.options.map((option, optionIndex) => (
                          <div key={option.id} className="flex items-center gap-2">
                            <Input
                              aria-label={`Choice ${optionIndex + 1}`}
                              maxLength={100}
                              value={option.label}
                              placeholder={`Choice ${optionIndex + 1}`}
                              onChange={(e) =>
                                update(question.id, (q) => (q.kind === "CHOICE" ? { ...q, options: q.options.map((o) => (o.id === option.id ? { ...o, label: e.target.value } : o)) } : q))
                              }
                            />
                            <IconButton
                              icon={<Trash2 />}
                              aria-label={`Remove choice ${optionIndex + 1}`}
                              disabled={question.options.length <= 2}
                              onClick={() => update(question.id, (q) => (q.kind === "CHOICE" ? { ...q, options: q.options.filter((o) => o.id !== option.id) } : q))}
                            />
                          </div>
                        ))}
                        {question.options.length < 20 && (
                          <div>
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => update(question.id, (q) => (q.kind === "CHOICE" ? { ...q, options: [...q.options, { id: localId(), label: "" }] } : q))}
                            >
                              <Plus className="size-4" />
                              Add a choice
                            </Button>
                          </div>
                        )}
                      </div>
                    </Field>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" disabled={customCount >= MAX_CUSTOM} onClick={() => add("TEXT")}>
          <TextCursorInput className="size-4" />
          Add short text
        </Button>
        <Button type="button" variant="secondary" disabled={customCount >= MAX_CUSTOM} onClick={() => add("CHOICE")}>
          <ListChecks className="size-4" />
          Add multiple choice
        </Button>
        <Button type="button" variant="secondary" onClick={() => setPreview(true)}>
          <Eye className="size-4" />
          Preview
        </Button>
      </div>

      <FormPreview open={preview} onOpenChange={setPreview} form={form} />
    </div>
  );
}

/** What a buyer sees for one ticket, to try out. Nothing is sent. */
function FormPreview({ open, onOpenChange, form }: { open: boolean; onOpenChange: (open: boolean) => void; form: RegistrationForm }) {
  const [draft, setDraft] = useState<HolderDraft>(emptyHolder);
  const questions = attendeeQuestions(form);
  return (
    <Modal open={open} onOpenChange={onOpenChange} size="md">
      <ModalHeader title="Preview" subtitle="What each ticket holder is asked. Nothing is saved." onClose={() => onOpenChange(false)} />
      <ModalBody>
        {questions.length === 0 ? (
          <p className="type-body m-0 text-text-soft">No attendee questions: buyers give their mobile once and the tickets can be unnamed.</p>
        ) : (
          <HolderCard
            index={0}
            ticketTypeName="General Admission"
            fields={holderFieldsOf(form)}
            questions={questions}
            value={draft}
            onChange={(key: HolderKey, value: string) => setDraft((d) => ({ ...d, [key]: value }))}
            onAnswer={(key, value) => setDraft((d) => ({ ...d, answers: { ...d.answers, [key]: value } }))}
          />
        )}
      </ModalBody>
      <ModalFooter>
        <Button type="button" onClick={() => onOpenChange(false)}>
          Done
        </Button>
      </ModalFooter>
    </Modal>
  );
}
