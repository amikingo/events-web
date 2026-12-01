"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DestructiveDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton, SkeletonStack } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import { describeApiError } from "@/lib/api/errors";
import { cancelWebsiteKey, createWebsiteKey, getWebsiteKey, updateWebsiteKey } from "@/lib/api/website-key";
import type { WebsiteSharing } from "@/lib/api/website-key";
import { formatMomentFull } from "@/lib/ethiopian-datetime";

const qk = (organizationId: string) => ["website-key", organizationId] as const;

/** What a key can share, in the order shown. Public events start on; the totals start off. */
const SHARED: ReadonlyArray<{ field: keyof WebsiteSharing; title: string; detail: string }> = [
  { field: "events", title: "Upcoming events", detail: "Your public events, shown to anyone who visits the website." },
  { field: "registration_totals", title: "Registration totals", detail: "How many are registered for each event and how many places are left. Only the website's admins see this." },
  { field: "check_in_totals", title: "Check-in totals", detail: "How many came through the door for each event. Only the website's admins see this." },
];
const NEW_KEY_SHARING: WebsiteSharing = { events: true, registration_totals: false, check_in_totals: false };

/** One label-and-value row. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)] sm:gap-4">
      <dt className="type-body-sm text-text-soft">{label}</dt>
      <dd className="type-body m-0 min-w-0 break-words text-text">{children}</dd>
    </div>
  );
}

function SharingSwitches({ value, disabled, onChange }: { value: WebsiteSharing; disabled?: boolean; onChange: (field: keyof WebsiteSharing, on: boolean) => void }) {
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
      {SHARED.map(({ field, title, detail }) => (
        <li key={field} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="type-body font-semibold text-text">{title}</span>
            <span className="type-body-sm text-text-soft">{detail}</span>
          </div>
          <Switch checked={value[field]} disabled={disabled} onCheckedChange={(on) => onChange(field, on)} aria-label={title} />
        </li>
      ))}
    </ul>
  );
}

/**
 * The key an organizer gives their own website, so it can show this organizer's events and, if switched on, their
 * totals. The key is shown once, right after it is made.
 */
export function WebsiteKeyCard({ organizationId }: { organizationId: string }) {
  const queryClient = useQueryClient();
  const current = useQuery({ queryKey: qk(organizationId), queryFn: ({ signal }) => getWebsiteKey(organizationId, signal) });
  const [draft, setDraft] = useState<WebsiteSharing>(NEW_KEY_SHARING);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: qk(organizationId) });
  // The key is shown once, so bring it into view: on a phone it appears above the button that made it.
  const showNewKey = useCallback((node: HTMLDivElement | null) => node?.scrollIntoView({ block: "nearest" }), []);

  const create = useMutation({
    mutationFn: () => createWebsiteKey(organizationId, draft),
    // The reply holds the key: it isn't kept anywhere but the screen.
    gcTime: 0,
    onSuccess: ({ website_key: key }) => {
      setNewKey(key);
      create.reset();
      void refresh();
    },
    onError: (error) => {
      toast.error("Couldn't create the key", { body: describeApiError(error, "organization") });
      void refresh();
    },
  });

  const share = useMutation({
    mutationFn: (changes: Partial<WebsiteSharing>) => updateWebsiteKey(organizationId, changes),
    onSuccess: (next) => {
      queryClient.setQueryData(qk(organizationId), next);
      toast.success("Sharing updated");
    },
    onError: (error) => {
      toast.error("Couldn't change what is shared", { body: describeApiError(error, "organization") });
      void refresh();
    },
  });

  const cancel = useMutation({
    mutationFn: () => cancelWebsiteKey(organizationId),
    onSuccess: () => {
      setNewKey(null);
      setDraft(NEW_KEY_SHARING);
      void refresh();
      toast.success("Key cancelled", { body: "The website can no longer read your events or totals." });
    },
    onError: (error) => toast.error("Couldn't cancel the key", { body: describeApiError(error, "organization") }),
  });

  if (current.isPending) {
    return (
      <SkeletonStack>
        <Skeleton shape="block" />
        <Skeleton shape="block" />
      </SkeletonStack>
    );
  }
  if (current.isError) {
    return <EmptyState size="sm" tone="danger" title="We couldn't load the website key" description={describeApiError(current.error, "organization")} />;
  }
  const key = current.data;

  return (
    <div className="flex flex-col gap-4">
      {newKey && (
        <div ref={showNewKey}>
          <Card>
            <CardHeader title="Copy your new key" subtitle="It is shown only now. Paste it into your website, on its Connected apps page." />
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
              <code data-testid="website-key" className="type-body-sm min-w-0 flex-1 break-all rounded-sm bg-surface-2 px-2 py-1.5 font-mono">
                {newKey}
              </code>
              <Button
                variant="secondary"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(newKey)
                    .then(() => toast.success("Key copied"))
                    .catch(() => toast.error("Couldn't copy the key", { body: "Select it and copy it yourself." }))
                }
              >
                <Copy className="size-4" />
                Copy
              </Button>
              <Button variant="secondary" onClick={() => setNewKey(null)}>
                I have saved it
              </Button>
            </div>
          </Card>
        </div>
      )}

      {key ? (
        <>
          <Card>
            <CardHeader title="Website key" subtitle="Your own website reads with this key. Keep it private." />
            <dl className="m-0 flex flex-col divide-y divide-border">
              <Row label="Key">
                <code className="font-mono">evw_••••{key.key_last4}</code>
              </Row>
              <Row label="Created">{formatMomentFull(key.created_at)}</Row>
              <Row label="Last used">{key.last_read_at ? formatMomentFull(key.last_read_at) : "Not used yet"}</Row>
            </dl>
            <div className="mt-3.5 border-t border-border pt-3.5">
              <Button variant="secondary" loading={cancel.isPending} loadingLabel="Cancelling" onClick={() => setCancelOpen(true)}>
                <Trash2 className="size-4" />
                Cancel key
              </Button>
            </div>
          </Card>
          <Card>
            <CardHeader title="What the website can read" subtitle="A change applies the next time the website asks, within about two minutes." />
            <SharingSwitches value={key.sharing} disabled={share.isPending} onChange={(field, on) => share.mutate({ [field]: on })} />
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader title="Connect your website" subtitle="Choose what your website may read, then create a key and paste it into the website." />
          <SharingSwitches value={draft} disabled={create.isPending} onChange={(field, on) => setDraft((value) => ({ ...value, [field]: on }))} />
          <div className="mt-3.5 border-t border-border pt-3.5">
            <Button loading={create.isPending} loadingLabel="Creating" onClick={() => create.mutate()}>
              <KeyRound className="size-4" />
              Create key
            </Button>
          </div>
        </Card>
      )}

      <DestructiveDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel the website key?"
        description="Your website stops showing your events and totals. This key never works again; you can create a new one."
        confirmLabel="Cancel key"
        cancelLabel="Keep key"
        onConfirm={() => {
          setCancelOpen(false);
          cancel.mutate();
        }}
      />
    </div>
  );
}
