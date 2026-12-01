"use client";

import { Building2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { IconTile } from "@/components/ui/icon-tile";
import { BellIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import type { OrganizerApplicationNotice } from "@/hooks/use-organizer-application-notice";
import { formatDate } from "@/lib/format";

interface ApplicationNoticesProps {
  notice: OrganizerApplicationNotice;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opens one application, or the list without an id. */
  onSelect: (applicationId?: string) => void;
}

/**
 * The bell for platform staff: the organizer applications waiting for a decision, listed under it. The library's top
 * bar bell has no panel of its own, so this one sits in its place beside the account menu.
 */
export function ApplicationNotices({ notice, open, onOpenChange, onSelect }: ApplicationNoticesProps) {
  const { rows, total, loading, failed } = notice;
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange} className="relative flex-none">
      <DropdownMenuTrigger asChild>
        <IconButton aria-label={total > 0 ? `Notifications, ${total} waiting` : "Notifications"} icon={<BellIcon />} statusDot={total > 0} />
      </DropdownMenuTrigger>
      <DropdownMenuContent portal align="end" className="max-h-[70vh] w-[min(340px,calc(100vw-16px))] overflow-y-auto">
        <p className="m-0 border-b border-border px-3 py-2.5 type-body-sm font-semibold text-text">Notifications</p>
        {loading ? (
          <div className="flex flex-col gap-2 p-3" aria-label="Loading notifications">
            <Skeleton shape="line" />
            <Skeleton shape="line" />
          </div>
        ) : rows.length === 0 ? (
          <p className="m-0 px-3 py-6 text-center type-body-sm text-text-faint">{failed ? "Notifications can't be loaded right now." : "No new notifications"}</p>
        ) : (
          rows.map((row) => (
            <DropdownMenuItem key={row.id} className="items-start gap-3 border-b border-border last:border-b-0" onClick={() => onSelect(row.id)}>
              <IconTile tone="accent" size="sm">
                <Building2 />
              </IconTile>
              <span className="flex min-w-0 flex-col">
                <span className="type-body-sm font-semibold text-text">New organizer application</span>
                <span className="break-words type-body-sm text-text-soft">{`${row.organization_name}, from ${row.full_name}`}</span>
                <span className="type-body-sm text-text-faint">{formatDate(row.created_at)}</span>
              </span>
            </DropdownMenuItem>
          ))
        )}
        {total > 0 && (
          <>
            <DropdownMenuSeparator className="my-0" />
            <DropdownMenuItem className="justify-center font-semibold text-accent-text" onClick={() => onSelect()}>
              {total > rows.length ? `See all ${total} applications` : "See all applications"}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
