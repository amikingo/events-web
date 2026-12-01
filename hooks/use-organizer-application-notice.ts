"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "@/components/ui/toaster";
import { listApplications } from "@/lib/api/organizer-applications";
import type { ApplicationSummary } from "@/lib/api/organizer-applications";
import { organizerApplicationQk } from "@/lib/query-keys";

/** How often the server is asked for new applications while the dashboard is on screen. */
const EVERY_MS = 30_000;
/** The newest few are enough to tell what is new. */
const PARAMS = { page: 1, pageSize: 5, status: "PENDING" } as const;

export interface OrganizerApplicationNotice {
  /** The newest applications waiting for a decision (up to 5). */
  rows: ApplicationSummary[];
  /** How many wait in all. */
  total: number;
  loading: boolean;
  failed: boolean;
}

/**
 * Tells platform staff about organizer applications: those waiting for a decision (for the bell), and a message when a
 * new one arrives while they work. `enabled`: only for those who may review them.
 */
export function useOrganizerApplicationNotice(enabled: boolean, open: () => void): OrganizerApplicationNotice {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: organizerApplicationQk.waiting(),
    queryFn: ({ signal }) => listApplications(PARAMS, signal),
    enabled,
    // It stops by itself while the tab is in the background, and asks again on return.
    refetchInterval: EVERY_MS,
    refetchOnWindowFocus: true,
    staleTime: 0,
    retry: false,
  });
  // The applications already known: null until the first answer, which announces nothing.
  const seen = useRef<Set<string> | null>(null);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });

  const rows = query.data?.data;
  useEffect(() => {
    if (!rows) return;
    const known = seen.current;
    seen.current = new Set([...(known ?? []), ...rows.map((row) => row.id)]);
    if (!known) return;
    const fresh = rows.filter((row) => !known.has(row.id));
    const first = fresh[0];
    if (!first) return;
    toast.info(fresh.length === 1 ? "New organizer application" : `${fresh.length} new organizer applications`, {
      id: "organizer-application-notice",
      body: fresh.length === 1 ? `${first.organization_name}, from ${first.full_name}` : "They are waiting for your decision.",
      // Stays until opened or closed: it asks for a decision.
      ms: undefined,
      actions: [{ label: "Show", onClick: () => openRef.current() }],
    });
    // The list on screen, if any, shows them too.
    void queryClient.invalidateQueries({ queryKey: organizerApplicationQk.lists() });
  }, [rows, queryClient]);

  return {
    rows: enabled ? (rows ?? []) : [],
    total: enabled ? (query.data?.totalItems ?? 0) : 0,
    loading: enabled && query.isPending,
    failed: query.isError,
  };
}
