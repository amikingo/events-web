"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Can, useModuleAccess } from "@/components/ability-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { DestructiveDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton, SkeletonStack } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import type { ColumnDef } from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";
import { describeApiError } from "@/lib/api/errors";
import { clearFormDefault, copyForm, createForm, deleteForm, getForm, listForms, setFormDefault, updateForm } from "@/lib/api/registration-forms";
import type { RegistrationForm, SavedForm } from "@/lib/api/registration-forms";
import { MODULE_CODES } from "@/lib/constants/modules";
import { formatMomentShort } from "@/lib/ethiopian-datetime";
import { formQk } from "@/lib/query-keys";
import { blankForm, categoryKey, formProblems, formSummary, toFormInput } from "@/lib/registration-form";
import { RegistrationFormBuilder } from "./registration-form-builder";

const MODULE = MODULE_CODES.EVENTS;

/** "conference" → "Conference", for showing a category key. */
const categoryLabel = (key: string) => key.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");

/**
 * The organization's saved registration forms (2 December 2026), at /events/forms: the list, and each form's own page
 * (/events/forms/new, /events/forms/{id}) with the same builder as the event editor, the categories it's the default
 * for, Copy and Delete. Changing a saved form or a default only affects events set up afterwards: events keep their
 * own copies.
 */
export function RegistrationFormsPage({ organizationId, formId, onOpen, onBack }: { organizationId: string; formId: string | null; onOpen: (id: string | null) => void; onBack: () => void }) {
  if (formId) return <SavedFormEditor organizationId={organizationId} formId={formId === "new" ? null : formId} onDone={onOpen} />;
  return <FormList organizationId={organizationId} onOpen={onOpen} onBack={onBack} />;
}

function FormList({ organizationId, onOpen, onBack }: { organizationId: string; onOpen: (id: string | null) => void; onBack: () => void }) {
  const queryClient = useQueryClient();
  const library = useQuery({ queryKey: formQk.library(organizationId), queryFn: ({ signal }) => listForms(organizationId, signal) });
  const fromStarter = useMutation({
    mutationFn: (starter: { name: string; form: RegistrationForm }) => createForm(organizationId, starter.name, toFormInput(starter.form)),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: formQk.all(organizationId) });
      toast.success("Form saved", { body: `“${saved.name}” is yours to change.` });
      onOpen(saved.id);
    },
    onError: (error) => toast.error("We couldn't save the form", { body: describeApiError(error, "form") }),
  });

  const columns: ColumnDef<SavedForm>[] = [
    { key: "name", header: "Form", primary: true, sortable: true, accessor: (r) => r.name, filterValue: (r) => r.name },
    { key: "questions", header: "Questions", accessor: (r) => formSummary(r.form), filter: false },
    {
      key: "defaults",
      header: "Default for",
      accessor: (r) => (r.default_for.length ? r.default_for.map(categoryLabel).join(", ") : "None"),
      filterValue: (r) => r.default_for.join(" "),
    },
    { key: "updated", header: "Updated", accessor: (r) => formatMomentShort(r.updated_at), filter: false },
  ];

  if (library.isError) {
    return <EmptyState size="lg" tone="danger" title="We couldn't load your forms" description={describeApiError(library.error, "form")} actions={<Button onClick={() => void library.refetch()}>Try again</Button>} />;
  }

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-0.5">
          <h1 className="type-h1 m-0 text-text">Registration forms</h1>
          <p className="type-body m-0 text-text-soft">Reusable sets of attendee questions. A category&apos;s default is suggested for its new events; events keep their own copy.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={onBack}>
            <ArrowLeft className="size-4" />
            Back to events
          </Button>
          <Can I="create" a={MODULE}>
            <Button onClick={() => onOpen("new")}>
              <Plus className="size-4" />
              New form
            </Button>
          </Can>
        </div>
      </div>

      <Table
        columns={columns}
        data={library.data?.forms ?? []}
        getRowId={(r) => r.id}
        title="Saved forms"
        loading={library.isPending}
        onRowClick={(r) => onOpen(r.id)}
        emptyState={<EmptyState title="No saved forms yet" description="Save one from an event's registration form, start from a starter below, or make a new one." />}
      />

      <Card>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="type-h3 m-0 text-text">Starters</h2>
            <p className="type-body-sm m-0 text-text-soft">Suggested for these categories until you set your own default. Copy one to change it.</p>
          </div>
          {library.isPending ? (
            <Skeleton shape="block" height={96} />
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {(library.data?.starters ?? []).map((starter) => (
                <li key={starter.key} className="flex flex-col gap-2 border-t border-border py-3 first:border-t-0 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col gap-0.5">
                    <span className="type-body font-medium text-text">{starter.name}</span>
                    <span className="type-body-sm text-text-soft">{formSummary(starter.form)}</span>
                  </div>
                  <Can I="create" a={MODULE}>
                    <Button variant="secondary" loading={fromStarter.isPending && fromStarter.variables?.name === starter.name} loadingLabel="Copying" onClick={() => fromStarter.mutate({ name: starter.name, form: starter.form })}>
                      <Copy className="size-4" />
                      Copy as my form
                    </Button>
                  </Can>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}

/** A saved form's own page: its name, questions, and the categories it's the default for. */
function SavedFormEditor({ organizationId, formId, onDone }: { organizationId: string; formId: string | null; onDone: (id: string | null) => void }) {
  const existing = useQuery({ queryKey: formQk.detail(organizationId, formId ?? ""), queryFn: ({ signal }) => getForm(organizationId, formId!, signal), enabled: formId !== null });
  if (formId && existing.isPending) {
    return (
      <SkeletonStack>
        <Skeleton shape="title" />
        <Skeleton shape="block" height={360} />
      </SkeletonStack>
    );
  }
  if (formId && existing.isError) {
    return <EmptyState size="lg" tone="danger" title="We couldn't load this form" description={describeApiError(existing.error, "form")} actions={<Button onClick={() => onDone(null)}>Back to forms</Button>} />;
  }
  return <SavedFormFields key={existing.data?.id ?? "new"} organizationId={organizationId} saved={existing.data ?? null} onDone={onDone} />;
}

function SavedFormFields({ organizationId, saved, onDone }: { organizationId: string; saved: SavedForm | null; onDone: (id: string | null) => void }) {
  const queryClient = useQueryClient();
  const { can } = useModuleAccess();
  const [name, setName] = useState(saved?.name ?? "");
  const [form, setForm] = useState<RegistrationForm>(saved?.form ?? blankForm());
  const [defaults, setDefaults] = useState<string[]>(saved?.default_for ?? []);
  const [category, setCategory] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const problems = formProblems(form);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: formQk.all(organizationId) });

  const save = useMutation({
    mutationFn: async () => {
      const kept = saved ? await updateForm(organizationId, saved.id, { name: name.trim(), form: toFormInput(form) }) : await createForm(organizationId, name.trim(), toFormInput(form));
      const before = saved?.default_for ?? [];
      for (const key of defaults.filter((k) => !before.includes(k))) await setFormDefault(organizationId, key, kept.id);
      for (const key of before.filter((k) => !defaults.includes(k))) await clearFormDefault(organizationId, key);
      return kept;
    },
    onSuccess: (kept) => {
      refresh();
      toast.success(saved ? "Form saved" : "Form created", { body: "Events that already use it keep their own copy." });
      onDone(kept.id);
    },
    onError: (error) => setFailure(describeApiError(error, "form")),
  });
  const copy = useMutation({
    mutationFn: () => copyForm(organizationId, saved!.id),
    onSuccess: (made) => {
      refresh();
      toast.success("Form copied", { body: `“${made.name}” is a separate form.` });
      onDone(made.id);
    },
    onError: (error) => toast.error("We couldn't copy the form", { body: describeApiError(error, "form") }),
  });
  const remove = useMutation({
    mutationFn: () => deleteForm(organizationId, saved!.id),
    onSuccess: () => {
      refresh();
      toast.success("Form deleted", { body: "Events that used it keep their own copy." });
      onDone(null);
    },
    onError: (error) => toast.error("We couldn't delete the form", { body: describeApiError(error, "form") }),
  });

  function addCategory() {
    const key = categoryKey(category);
    if (key && !defaults.includes(key)) setDefaults([...defaults, key]);
    setCategory("");
  }

  function submit() {
    if (!name.trim()) return setFailure("Give the form a name.");
    if (problems.length > 0) return setFailure(problems.join(" "));
    setFailure(null);
    save.mutate();
  }

  const editable = saved ? can("update", MODULE) : can("create", MODULE);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-0.5">
          <h1 className="type-h1 m-0 text-text">{saved ? saved.name : "New registration form"}</h1>
          <p className="type-body m-0 text-text-soft">Changes apply to events set up from now on. Events that already use this form keep their copy.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => onDone(null)}>
            <ArrowLeft className="size-4" />
            Back to forms
          </Button>
          {saved && (
            <Can I="create" a={MODULE}>
              <Button variant="secondary" loading={copy.isPending} loadingLabel="Copying" onClick={() => copy.mutate()}>
                <Copy className="size-4" />
                Copy
              </Button>
            </Can>
          )}
          {editable && (
            <Button loading={save.isPending} loadingLabel="Saving" onClick={submit}>
              {saved ? "Save form" : "Create form"}
            </Button>
          )}
        </div>
      </div>

      {failure && <ErrorBanner>{failure}</ErrorBanner>}

      <Card>
        <div className="flex flex-col gap-5">
          <Field label="Name" htmlFor="sf-name" required hint="Your organization's forms have different names.">
            <Input id="sf-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Conference form" autoComplete="off" />
          </Field>
          <Field label="Questions" hint="What each ticket holder is asked, in this order.">
            <RegistrationFormBuilder form={form} onChange={setForm} />
          </Field>
          <Field label="Default for these categories" hint="New events in a category suggest its default. One default per category: adding one here replaces any other form's.">
            <div className="flex flex-col gap-3">
              {defaults.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {defaults.map((key) => (
                    <Chip key={key} onRemove={() => setDefaults(defaults.filter((k) => k !== key))} removeLabel={`Stop being the default for ${categoryLabel(key)}`}>
                      {categoryLabel(key)}
                    </Chip>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Input
                  aria-label="Category"
                  className="sm:max-w-[260px]"
                  value={category}
                  maxLength={80}
                  placeholder="e.g. Conference"
                  onChange={(e) => setCategory(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCategory();
                    }
                  }}
                />
                <Button type="button" variant="secondary" disabled={!categoryKey(category)} onClick={addCategory}>
                  Add category
                </Button>
              </div>
            </div>
          </Field>
        </div>
      </Card>

      {saved && (
        <Can I="delete" a={MODULE}>
          <Card>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-0.5">
                <span className="type-body font-semibold text-text">Delete this form</span>
                <span className="type-body-sm text-text-soft">Its category defaults go too. Events that used it keep their own copy.</span>
              </div>
              <Button variant="danger" onClick={() => setDeleting(true)}>
                <Trash2 className="size-4" />
                Delete form
              </Button>
            </div>
          </Card>
          <DestructiveDialog
            open={deleting}
            onOpenChange={setDeleting}
            title={`Delete ${saved.name}?`}
            description="This can't be undone. Events that used it keep their questions."
            confirmName={saved.name}
            confirmLabel="Delete form"
            loading={remove.isPending}
            onConfirm={() => remove.mutate()}
          />
        </Can>
      )}
    </div>
  );
}
