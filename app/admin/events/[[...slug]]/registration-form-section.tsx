"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Library, Save, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { AlertCard } from "@/components/ui/alert-card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Note } from "@/components/ui/note";
import { SelectCard } from "@/components/ui/select-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import { describeApiError } from "@/lib/api/errors";
import { createForm, listForms, setFormDefault, suggestForm } from "@/lib/api/registration-forms";
import type { RegistrationForm } from "@/lib/api/registration-forms";
import { formQk } from "@/lib/query-keys";
import { asksAttendees, blankForm, categoryKey, formProblems, formSummary, toFormInput } from "@/lib/registration-form";
import { RegistrationFormBuilder } from "./registration-form-builder";

/** "Conference (your default)", "Festival (starter)", "Blank". */
function sourceText(form: RegistrationForm): string {
  if (form.source.kind === "BLANK") return "Blank";
  return `${form.source.name ?? "A saved form"} (${form.source.kind === "STARTER" ? "starter" : "saved form"})`;
}

const sameSource = (a: RegistrationForm, b: RegistrationForm) => a.source.kind === b.source.kind && a.source.id === b.source.id;

interface RegistrationFormSectionProps {
  organizationId: string;
  /** The event's category as typed in the editor right now. */
  category: string;
  form: RegistrationForm;
  onChange: (form: RegistrationForm) => void;
  /** A new event: the category's suggestion is applied by itself until the questions are edited. */
  isNew: boolean;
}

/**
 * The event editor's "Registration form" (2 December 2026): one form for all the event's ticket types.
 * - The category suggests a form: the organizer's own default for it, else the platform's starter. A new event takes it
 *   until the questions are edited; after that (or on an existing event) changing the category only offers it.
 * - Staff can use the suggestion, choose another saved form, start blank, or edit the questions here. The form is saved
 *   with the event (the event keeps its own copy).
 * - Saving it as a reusable form, and making that the category's default, are separate actions.
 */
export function RegistrationFormSection({ organizationId, category, form, onChange, isNew }: RegistrationFormSectionProps) {
  const queryClient = useQueryClient();
  const key = categoryKey(category);
  // The questions were edited by hand since the last form was applied: a suggestion is then only offered.
  const [touched, setTouched] = useState(!isNew);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [blankOpen, setBlankOpen] = useState(false);
  const [saveAs, setSaveAs] = useState(false);
  const [name, setName] = useState("");
  const [makeDefault, setMakeDefault] = useState(true);

  // A category typed quickly asks once it settles.
  const [settled, setSettled] = useState(key);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(key), 400);
    return () => clearTimeout(timer);
  }, [key]);
  const suggestion = useQuery({
    queryKey: formQk.suggestion(organizationId, settled),
    queryFn: ({ signal }) => suggestForm(organizationId, settled, signal),
    enabled: settled !== "",
  });
  const suggested = settled !== "" ? (suggestion.data?.form ?? null) : null;

  // A new event follows its category until someone edits the questions or picks a form: the category's suggestion, or
  // a blank form when it has none (a custom category, or no category).
  const noSuggestion = settled === "" || (suggestion.isSuccess && suggestion.data.source === "NONE");
  useEffect(() => {
    if (touched) return;
    if (suggested && !sameSource(form, suggested)) onChange(suggested);
    else if (!suggested && noSuggestion && form.source.kind !== "BLANK") onChange(blankForm());
  }, [touched, suggested, noSuggestion, form, onChange]);

  /** Applying a form: only the category's own suggestion keeps a new event following its category. */
  function apply(next: RegistrationForm) {
    onChange(next);
    setTouched(!(isNew && suggested !== null && sameSource(next, suggested)));
    setDismissed(null);
  }

  const offer = touched && suggested && !sameSource(form, suggested) && dismissed !== settled ? suggested : null;
  const problems = formProblems(form);

  const save = useMutation({
    mutationFn: async () => {
      const saved = await createForm(organizationId, name.trim(), toFormInput(form));
      if (makeDefault && key) await setFormDefault(organizationId, key, saved.id);
      return saved;
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: formQk.all(organizationId) });
      // From now on the event's form is based on this saved form.
      onChange({ ...form, source: { kind: "SAVED", id: saved.id, name: saved.name } });
      setSaveAs(false);
      setName("");
      toast.success("Form saved", { body: makeDefault && key ? `New ${category.trim()} events will suggest it. This event keeps its own copy.` : "Use it for other events from “Choose a saved form”." });
    },
    onError: (error) => toast.error("We couldn't save the form", { body: describeApiError(error, "form") }),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <span className="type-body text-text">
          {asksAttendees(form) ? formSummary(form) : "No attendee questions: buyers give their mobile once and the tickets can be unnamed."}
        </span>
        <span className="type-body-sm text-text-soft">Based on: {sourceText(form)}. One form for every ticket type of this event.</span>
      </div>

      {offer && (
        <AlertCard
          tone="info"
          title={`Suggested for ${category.trim()}: ${sourceText(offer)}`}
          body="Apply it to replace these questions, or keep yours."
          actions={
            <span className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => apply(offer)}>
                Apply suggestion
              </Button>
              <Button type="button" variant="secondary" onClick={() => setDismissed(settled)}>
                Keep mine
              </Button>
            </span>
          }
        />
      )}

      <div className="flex flex-wrap gap-2">
        {suggested && !sameSource(form, suggested) && !offer && (
          <Button type="button" variant="secondary" onClick={() => apply(suggested)}>
            <Sparkles className="size-4" />
            Use the suggestion
          </Button>
        )}
        <Button type="button" variant="secondary" onClick={() => setPicking(true)}>
          <Library className="size-4" />
          Choose a saved form
        </Button>
        <Button type="button" variant="secondary" onClick={() => (asksAttendees(form) ? setBlankOpen(true) : apply(blankForm()))}>
          <FileText className="size-4" />
          Start blank
        </Button>
      </div>

      <RegistrationFormBuilder
        form={form}
        onChange={(next) => {
          setTouched(true);
          onChange(next);
        }}
      />

      {problems.length > 0 && <Note>{problems.join(" ")}</Note>}

      {saveAs ? (
        <div className="flex flex-col gap-3 rounded-md border border-border p-4">
          <Field label="Form name" htmlFor="rf-save-name" required hint="Your organization's forms have different names.">
            <Input id="rf-save-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={key ? `${category.trim()} form` : "e.g. Conference form"} autoComplete="off" />
          </Field>
          {key && <Switch checked={makeDefault} onCheckedChange={setMakeDefault} label={`Make it the default for ${category.trim()}`} />}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setSaveAs(false)}>
              Cancel
            </Button>
            <Button type="button" loading={save.isPending} loadingLabel="Saving" disabled={!name.trim() || problems.length > 0} onClick={() => save.mutate()}>
              Save form
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button type="button" variant="secondary" disabled={problems.length > 0} onClick={() => setSaveAs(true)}>
            <Save className="size-4" />
            Save as a reusable form
          </Button>
        </div>
      )}

      <FormPicker
        open={picking}
        onOpenChange={setPicking}
        organizationId={organizationId}
        onPick={(picked) => {
          apply(picked);
          setPicking(false);
        }}
      />
      <ConfirmDialog
        open={blankOpen}
        onOpenChange={setBlankOpen}
        title="Start with a blank form?"
        description="This removes the questions above. Buyers will give their mobile once and the tickets can be unnamed."
        confirmLabel="Start blank"
        cancelLabel="Keep questions"
        onConfirm={() => {
          apply(blankForm());
          setBlankOpen(false);
        }}
      />
    </div>
  );
}

/** Pick one of the organization's saved forms or a platform starter, to copy into the event. */
function FormPicker({ open, onOpenChange, organizationId, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; organizationId: string; onPick: (form: RegistrationForm) => void }) {
  const library = useQuery({ queryKey: formQk.library(organizationId), queryFn: ({ signal }) => listForms(organizationId, signal), enabled: open });
  return (
    <Modal open={open} onOpenChange={onOpenChange} size="md">
      <ModalHeader title="Choose a saved form" subtitle="The event gets its own copy: later changes to the saved form don't change it." onClose={() => onOpenChange(false)} />
      <ModalBody>
        {library.isPending ? (
          <Skeleton shape="block" height={180} />
        ) : library.isError ? (
          <EmptyState title="We couldn't load your forms" description={describeApiError(library.error, "form")} />
        ) : (
          <div className="flex flex-col gap-2">
            {library.data.forms.map((saved) => (
              <SelectCard
                key={saved.id}
                selected={false}
                onClick={() => onPick({ ...saved.form, source: { kind: "SAVED", id: saved.id, name: saved.name } })}
                title={saved.name}
                subtitle={formSummary(saved.form)}
              />
            ))}
            {library.data.starters.map((starter) => (
              <SelectCard key={starter.key} selected={false} onClick={() => onPick(starter.form)} title={`${starter.name} (starter)`} subtitle={formSummary(starter.form)} />
            ))}
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
      </ModalFooter>
    </Modal>
  );
}
