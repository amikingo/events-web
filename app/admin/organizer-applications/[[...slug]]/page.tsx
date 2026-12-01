"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import type { ReactNode } from "react";
import { useModuleAccess } from "@/components/ability-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Field } from "@/components/ui/field";
import { UserIcon } from "@/components/ui/icons";
import { InputAddon, InputGroup } from "@/components/ui/input";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Note } from "@/components/ui/note";
import { RecordHeading, RecordKv, RecordRailCard } from "@/components/ui/record-view";
import { RecordWorkspace, parseRecordPath, recordPath } from "@/components/ui/record-workspace";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton, SkeletonStack } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { Table } from "@/components/ui/table";
import type { ColumnDef } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toaster";
import { ApiError } from "@/lib/api-client";
import { describeApiError } from "@/lib/api/errors";
import { approveApplication, downloadDocument, getApplication, listApplications, rejectApplication } from "@/lib/api/organizer-applications";
import type { ApplicationDetail, ApplicationDocument, ApplicationStatus, ApplicationSummary } from "@/lib/api/organizer-applications";
import { MODULE_CODES } from "@/lib/constants/modules";
import { formatDate } from "@/lib/format";
import { ATTENDANCE, EVENTS_RUN, ORGANIZER_TYPES, SOCIAL_FIELDS, categoryName, fileSize, labelOf } from "@/lib/organizer-application";
import { organizationQk, organizerApplicationQk } from "@/lib/query-keys";

const BASE = "/admin/organizer-applications";

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

const columns: ColumnDef<ApplicationSummary>[] = [
  {
    key: "organization",
    header: "Organization",
    primary: true,
    filterValue: (r) => r.organization_name,
    accessor: (r) => (
      <div className="flex items-center gap-3">
        <Avatar initials={initialsOf(r.organization_name)} size={32} />
        <div className="flex min-w-0 flex-col">
          <span className="type-body font-medium text-text">{r.organization_name}</span>
          <span className="type-body-sm text-text-faint">{labelOf(ORGANIZER_TYPES, r.organizer_type)}</span>
        </div>
      </div>
    ),
  },
  { key: "applicant", header: "Applicant", filterValue: (r) => r.full_name, accessor: (r) => r.full_name },
  { key: "city", header: "City", filterValue: (r) => r.city, accessor: (r) => r.city },
  { key: "status", header: "Status", filterValue: (r) => r.status, render: (r) => <StatusPill kind="approval" status={r.status} /> },
  { key: "sent", header: "Sent", filterValue: (r) => r.created_at, accessor: (r) => formatDate(r.created_at) },
];

/** Change the address without rebuilding the page (so a record page loads once). */
function go(path: string) {
  window.history.pushState(null, "", path);
}

const useDetail = (id: string) => useQuery({ queryKey: organizerApplicationQk.detail(id), queryFn: ({ signal }) => getApplication(id, signal) });

/** What can be shown on screen: the formats the API accepts, and nothing else. */
const PREVIEWABLE = ["application/pdf", "image/jpeg", "image/png"];

/** Saves the licence to this computer. */
function useDownloadLicence(id: string, name: string) {
  return useMutation({
    mutationFn: () => downloadDocument(id),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement("a"), { href: url, download: name });
      link.click();
      URL.revokeObjectURL(url);
    },
    onError: (error) => toast.error("Couldn't download the licence", { body: describeApiError(error, "document") }),
  });
}

/**
 * The licence in a pop-up. A stranger's file: it is shown only as the picture or PDF the API found it to be (never as
 * a web page, whatever it contains), from a temporary address that ends when the pop-up closes.
 */
function LicencePreview({ id, file, onClose }: { id: string; file: ApplicationDocument; onClose: () => void }) {
  const download = useDownloadLicence(id, file.file_name);
  const query = useQuery({
    queryKey: [...organizerApplicationQk.detail(id), "document"],
    queryFn: async () => new Blob([await downloadDocument(id)], { type: file.content_type }),
    // Fetched afresh each time and not kept after closing: it is private.
    gcTime: 0,
  });
  const blob = query.data;
  const show = useCallback(
    (element: HTMLImageElement | HTMLIFrameElement | null) => {
      if (!element || !blob) return;
      const url = URL.createObjectURL(blob);
      element.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob],
  );
  const pdf = file.content_type === "application/pdf";
  return (
    <Modal open size="lg" onOpenChange={(open) => !open && onClose()} aria-label="Business licence">
      <ModalHeader title="Business licence" subtitle={`${file.file_name} · ${fileSize(file.size_bytes)}`} onClose={onClose} />
      <ModalBody>
        {query.isPending ? (
          <Skeleton shape="block" height={360} />
        ) : query.isError ? (
          <ErrorBanner>{describeApiError(query.error, "document")}</ErrorBanner>
        ) : pdf ? (
          <div className="flex flex-col gap-2">
            <iframe ref={show} title={file.file_name} className="h-[65vh] w-full rounded-sm border border-border bg-surface-2" />
            <p className="m-0 type-body-sm text-text-faint sm:hidden">If the PDF doesn&apos;t show on this phone, download it.</p>
          </div>
        ) : (
          // A plain <img>: the picture is only in this browser's memory, so next/image can't fetch it.
          // eslint-disable-next-line @next/next/no-img-element
          <img ref={show} alt={`Business licence: ${file.file_name}`} className="mx-auto max-h-[65vh] max-w-full rounded-sm object-contain" />
        )}
      </ModalBody>
      <ModalFooter>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
        <Button loading={download.isPending} loadingLabel="Downloading" onClick={() => download.mutate()}>
          Download
        </Button>
      </ModalFooter>
    </Modal>
  );
}

/** The licence on the record: its name, and View and Download. */
function Licence({ id, file }: { id: string; file: ApplicationDocument }) {
  const [viewing, setViewing] = useState(false);
  const download = useDownloadLicence(id, file.file_name);
  return (
    <span className="flex flex-col items-start gap-1.5">
      <span>{`${file.file_name} (${fileSize(file.size_bytes)})`}</span>
      <span className="flex flex-wrap gap-2">
        {PREVIEWABLE.includes(file.content_type) && (
          <Button variant="secondary" onClick={() => setViewing(true)}>
            View
          </Button>
        )}
        <Button variant="secondary" loading={download.isPending} loadingLabel="Downloading" onClick={() => download.mutate()}>
          Download
        </Button>
      </span>
      {viewing && <LicencePreview id={id} file={file} onClose={() => setViewing(false)} />}
    </span>
  );
}

/** An answer that was left empty: a faint dash, said in words to screen readers. */
const NOT_GIVEN = (
  <span className="text-text-faint">
    <span aria-hidden="true">—</span>
    <span className="sr-only">Not given</span>
  </span>
);

/** Everything an applicant gave, a row for each subject. */
const SUBJECTS = [
  { id: "applicant", label: "Applicant" },
  { id: "organization", label: "Organization" },
  { id: "business", label: "Business" },
  { id: "experience", label: "Experience" },
  { id: "payout", label: "Payout" },
  { id: "agreement", label: "Agreement" },
];

/** The page's tabs, and the rows each shows. */
const TABS = [
  { id: "all", label: "All", rows: SUBJECTS.map((s) => s.id) },
  { id: "organization", label: "Organization", rows: ["applicant", "organization"] },
  { id: "business", label: "Business", rows: ["business"] },
  { id: "experience", label: "Experience", rows: ["experience"] },
  { id: "payout", label: "Payout", rows: ["payout"] },
];

/**
 * What the applicant wrote. Every field keeps its place, answered or not, so applications can be compared. Text only:
 * a link they typed is shown, never made clickable. With a `tab` (the page) its rows show, and the tab "All" puts a
 * subject and its fields on one line (the library's label list has two columns only, so those are laid out here);
 * without one (the side panel) everything shows, one subject under the other.
 */
function Answers({ id, tab }: { id: string; tab?: string }) {
  const query = useDetail(id);
  if (query.isPending) {
    return (
      <SkeletonStack>
        <Skeleton shape="block" />
        <Skeleton shape="block" />
      </SkeletonStack>
    );
  }
  if (query.isError) return <EmptyState size="sm" tone="danger" title="We couldn't load the application" description={describeApiError(query.error, "application")} />;
  const a: ApplicationDetail = query.data;
  const links = SOCIAL_FIELDS.filter(({ key }) => a.social_links[key]).map(({ key, label }) => `${label}: ${a.social_links[key]}`);
  const rows: { id: string; items: { label: string; value: ReactNode }[] }[] = [
    {
      id: "applicant",
      items: [
        { label: "Full name", value: a.full_name },
        { label: "Mobile", value: a.mobile },
        { label: "Email", value: a.email },
      ],
    },
    {
      id: "organization",
      items: [
        { label: "Name", value: a.organization_name },
        { label: "Type", value: labelOf(ORGANIZER_TYPES, a.organizer_type) },
        { label: "About", value: a.description },
        { label: "Social links", value: links.join(", ") },
      ],
    },
    {
      id: "business",
      items: [
        { label: "City", value: a.city },
        { label: "Address", value: a.address },
        { label: "TIN", value: a.tin },
        // Only older applications typed a licence number.
        ...(a.trade_license_number ? [{ label: "Licence number", value: a.trade_license_number }] : []),
        { label: "Contact's role", value: a.contact_role },
        { label: "Business licence", value: a.document && <Licence id={a.id} file={a.document} /> },
      ],
    },
    {
      id: "experience",
      items: [
        { label: "Events run", value: labelOf(EVENTS_RUN, a.events_run) },
        { label: "Crowd size", value: labelOf(ATTENDANCE, a.typical_attendance) },
        { label: "Kinds of events", value: a.categories.map(categoryName).join(", ") },
        { label: "Past events", value: a.experience },
      ],
    },
    {
      id: "payout",
      items: [
        { label: "Bank", value: a.payout?.bank_name },
        { label: "Account holder", value: a.payout?.account_name },
        { label: "Account number", value: a.payout?.account_number },
      ],
    },
    {
      id: "agreement",
      items: [
        { label: "Terms accepted", value: formatDate(a.terms_accepted_at) },
        { label: "Terms version", value: a.terms_version },
      ],
    },
  ];
  const shown = TABS.find((t) => t.id === tab)?.rows;
  const oneLine = tab === "all";
  return (
    <div className="flex flex-col gap-3">
      {a.review_note && <Note className="mt-0">{`Rejected because: ${a.review_note}`}</Note>}
      <div className="divide-y divide-border rounded-md border border-border">
        {rows
          .filter((row) => !shown || shown.includes(row.id))
          .map((row) => {
            const label = SUBJECTS.find((s) => s.id === row.id)!.label;
            const items = row.items.map((item) => ({ label: item.label, value: item.value || NOT_GIVEN }));
            return oneLine ? (
              <section key={row.id} className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[120px_minmax(0,1fr)] md:gap-4">
                <h3 className="m-0 type-body-sm font-semibold text-text">{label}</h3>
                <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
                  {items.map((item) => (
                    <div key={item.label} className="flex min-w-0 flex-col">
                      <dt className="type-body-sm text-text-faint">{item.label}</dt>
                      <dd className="m-0 break-words type-body-sm font-medium text-text [overflow-wrap:anywhere]">{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : (
              <section key={row.id} className="flex flex-col p-4">
                {(!shown || shown.length > 1) && <RecordHeading>{label}</RecordHeading>}
                <RecordKv items={items} />
              </section>
            );
          })}
      </div>
    </div>
  );
}

/** Approve: confirm, with the web address for a name that can't make one (or one already taken). */
function ApproveDialog({ application, onClose }: { application: ApplicationSummary; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [slug, setSlug] = useState("");
  const approve = useMutation({
    mutationFn: () => approveApplication(application.id, slug.trim() || undefined),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: organizerApplicationQk.all() });
      void queryClient.invalidateQueries({ queryKey: organizationQk.all() });
      toast.success("Application approved", { body: `${application.organization_name} was created, with ${application.full_name} as Owner.` });
      onClose();
    },
  });
  const error = approve.error;
  const field = error instanceof ApiError ? (error.details as { field?: string } | undefined)?.field : undefined;
  const slugProblem = error instanceof ApiError && (field === "slug" || (error.code === "validation_error" && /slug|address|name/i.test(error.message)));
  const message = !error ? undefined : field === "user_id" ? "This person has become staff elsewhere, so they can't own a new organization." : slugProblem ? undefined : describeApiError(error, "application");
  return (
    <Modal open size="sm" onOpenChange={(open) => !open && !approve.isPending && onClose()} aria-label={`Approve ${application.organization_name}`}>
      <ModalHeader title={`Approve ${application.organization_name}?`} onClose={onClose} />
      <ModalBody>
        <div className="flex flex-col gap-4">
          {message && <ErrorBanner>{message}</ErrorBanner>}
          <p className="m-0 type-body text-text-soft">{`This creates the organization and makes ${application.full_name} its Owner. An SMS tells them how to sign in and start.`}</p>
          <Field
            label="Web address (optional)"
            htmlFor="oa-approve-slug"
            hint="Left empty, it's made from the name."
            error={slugProblem ? (field === "slug" ? "Another organization uses this address. Type a different one." : "Type an address with lower-case Latin letters, like selam-events.") : undefined}
          >
            <InputGroup id="oa-approve-slug" leading={<InputAddon>events/</InputAddon>} value={slug} error={slugProblem} placeholder="selam-events" autoComplete="off" spellCheck={false} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
          </Field>
        </div>
      </ModalBody>
      <ModalFooter>
        <Button variant="secondary" disabled={approve.isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button loading={approve.isPending} loadingLabel="Approving" onClick={() => approve.mutate()}>
          Approve application
        </Button>
      </ModalFooter>
    </Modal>
  );
}

function RejectDialog({ application, onClose }: { application: ApplicationSummary; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const reject = useMutation({
    mutationFn: () => rejectApplication(application.id, reason.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: organizerApplicationQk.all() });
      toast.success("Application rejected");
      onClose();
    },
  });
  return (
    <Modal open size="sm" onOpenChange={(open) => !open && !reject.isPending && onClose()} aria-label={`Reject ${application.organization_name}`}>
      <ModalHeader title={`Reject ${application.organization_name}?`} onClose={onClose} />
      <ModalBody>
        <div className="flex flex-col gap-4">
          {reject.isError && <ErrorBanner>{describeApiError(reject.error, "application")}</ErrorBanner>}
          <Field label="Reason" htmlFor="oa-reject-reason" required hint="Sent to the applicant by SMS. They may apply again." error={missing ? "Write why, so they know what to fix." : undefined}>
            <Textarea
              id="oa-reject-reason"
              rows={4}
              maxLength={1000}
              value={reason}
              error={missing}
              placeholder="e.g. We couldn't confirm the trade licence number."
              onChange={(e) => {
                setReason(e.target.value);
                setMissing(false);
              }}
            />
          </Field>
        </div>
      </ModalBody>
      <ModalFooter>
        <Button variant="secondary" disabled={reject.isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" loading={reject.isPending} loadingLabel="Rejecting" onClick={() => (reason.trim().length < 3 ? setMissing(true) : reject.mutate())}>
          Reject application
        </Button>
      </ModalFooter>
    </Modal>
  );
}

type Filter = ApplicationStatus | "ALL";

function ApplicationsView() {
  const pathname = usePathname();
  const { can } = useModuleAccess();
  const location = parseRecordPath(BASE, pathname);
  const [filter, setFilter] = useState<Filter>("PENDING");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [deciding, setDeciding] = useState<{ application: ApplicationSummary; approve: boolean } | null>(null);
  const params = { page, pageSize, ...(filter === "ALL" ? {} : { status: filter }) };
  const list = useQuery({ queryKey: organizerApplicationQk.list(params), queryFn: ({ signal }) => listApplications(params, signal), placeholderData: keepPreviousData });

  // A record opened by link, or one just decided, may not be on the page shown: load it on its own.
  const openId = location.mode === "page" ? String(location.id) : null;
  const onPage = list.data?.data.some((a) => a.id === openId) ?? false;
  const single = useQuery({ queryKey: organizerApplicationQk.detail(openId ?? ""), queryFn: ({ signal }) => getApplication(openId!, signal), enabled: Boolean(openId) && !onPage });
  const rows = list.data?.data ?? [];
  const records: ApplicationSummary[] = single.data && !onPage ? [...rows, single.data] : rows;

  if (list.isError) {
    const closed = list.error instanceof ApiError && list.error.code === "route_not_found";
    return (
      <EmptyState
        size="lg"
        tone="danger"
        title="We couldn't load the applications"
        description={closed ? "The server doesn't have organizer applications yet. Update the API and run its migration." : describeApiError(list.error, "application")}
        actions={<Button onClick={() => void list.refetch()}>Try again</Button>}
      />
    );
  }

  const mayDecide = can("create", MODULE_CODES.ORGANIZATIONS);
  const empty = { PENDING: "No applications waiting", APPROVED: "No approved applications", REJECTED: "No rejected applications", ALL: "No applications yet" }[filter];

  return (
    <>
      <RecordWorkspace
        fit
        inlineToasts={false}
        className={location.mode === "list" ? undefined : "h-[calc(100vh-170px)] min-h-[520px]"}
        records={records}
        getId={(a) => a.id}
        noun="application"
        listLabel="Organizer applications"
        location={location}
        onLocationChange={(next) => go(recordPath(BASE, next))}
        list={({ onRowClick, activeRowId, highlightIds, onVisibleRowsChange }) => (
          <Table
            columns={columns}
            data={rows}
            getRowId={(r) => r.id}
            title="Organizer applications"
            loading={list.isPending}
            page={page}
            onPageChange={setPage}
            rowsPerPage={pageSize}
            onRowsPerPageChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            totalRows={list.data?.totalItems ?? 0}
            searchable={false}
            filters={false}
            onRowClick={onRowClick}
            activeRowId={activeRowId}
            highlightIds={highlightIds}
            onVisibleRowsChange={onVisibleRowsChange}
            emptyState={<EmptyState icon={<UserIcon />} title={empty} description="People apply on the public site, under Become an organizer." />}
            toolbarActions={
              <SegmentedControl
                aria-label="Which applications"
                options={[
                  { value: "PENDING", label: "Waiting" },
                  { value: "APPROVED", label: "Approved" },
                  { value: "REJECTED", label: "Rejected" },
                  { value: "ALL", label: "All" },
                ]}
                value={filter}
                onValueChange={(value) => {
                  setFilter(value as Filter);
                  setPage(1);
                }}
              />
            }
            className="rounded-none border-none shadow-none"
          />
        )}
        identity={(a) => ({
          primary: a.status === "PENDING" && mayDecide ? { label: "Approve", onClick: () => setDeciding({ application: a, approve: true }) } : undefined,
          menu: a.status === "PENDING" && mayDecide ? [{ label: "Reject application", destructive: true, onClick: () => setDeciding({ application: a, approve: false }) }] : [],
          avatar: <Avatar initials={initialsOf(a.organization_name)} size={48} />,
          name: a.organization_name,
          status: <StatusPill kind="approval" status={a.status} />,
          meta: `${a.full_name} · Sent ${formatDate(a.created_at)}`,
        })}
        stats={(a) => [
          { label: "Type", value: labelOf(ORGANIZER_TYPES, a.organizer_type) },
          { label: "City", value: a.city },
          { label: "Mobile", value: a.mobile },
        ]}
        panel={(a) => <Answers key={a.id} id={a.id} />}
        page={{
          tabs: TABS,
          // Each tab loads with the application, which has its own skeleton.
          loadingMs: 0,
          content: (a, tab) => <Answers key={a.id} id={a.id} tab={tab} />,
          rail: (a) => (
            <RecordRailCard title="Decision">
              <RecordKv
                single
                items={[
                  { label: "Status", value: <StatusPill kind="approval" status={a.status} /> },
                  { label: "Sent", value: formatDate(a.created_at) },
                  { label: "Decided", value: a.reviewed_at ? formatDate(a.reviewed_at) : "Not yet" },
                ]}
              />
            </RecordRailCard>
          ),
        }}
        form={{
          sections: [],
          toValues: () => ({}),
          onSave: (_values, existing) => {
            if (existing) return existing;
            throw new Error("Applications come from the public site.");
          },
        }}
      />
      {deciding && (deciding.approve ? <ApproveDialog application={deciding.application} onClose={() => setDeciding(null)} /> : <RejectDialog application={deciding.application} onClose={() => setDeciding(null)} />)}
    </>
  );
}

export default function OrganizerApplicationsPage() {
  return (
    <Suspense>
      <ApplicationsView />
    </Suspense>
  );
}
