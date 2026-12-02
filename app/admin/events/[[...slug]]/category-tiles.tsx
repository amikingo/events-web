"use client";

import { useQuery } from "@tanstack/react-query";
import { GraduationCap, HeartHandshake, Mic, Music, PartyPopper, PenLine, Presentation, Store, Tag, Tent, Trophy, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { listForms } from "@/lib/api/registration-forms";
import { formQk } from "@/lib/query-keys";
import { categoryKey, formSummary } from "@/lib/registration-form";

/** Each preset category's icon (the list itself, with its starter forms, comes from the API). */
const ICONS: Record<string, LucideIcon> = {
  conference: Presentation,
  "workshop-or-training": GraduationCap,
  "seminar-or-talk": Mic,
  "exhibition-or-expo": Store,
  festival: Tent,
  "concert-or-music": Music,
  "party-or-nightlife": PartyPopper,
  sports: Trophy,
  "charity-or-fundraiser": HeartHandshake,
  "community-or-faith": Users,
};

/**
 * The event's category as chips (2 December 2026): the preset categories, each with an icon, in the API's order, then
 * **Custom**, which opens a box to type the organizer's own category (no starter: it starts with a blank form).
 * - A preset chip saves its name, and picks the attendee form below: the organization's own default for it, else its
 *   starter. One line under the chips says what that form asks.
 * - Clicking the chosen chip clears it (the category stays optional).
 * - An event whose category isn't a preset opens on Custom with its name in the box.
 * - If the list can't load, the plain text box comes back.
 */
export function CategoryTiles({ organizationId, value, onChange, id }: { organizationId: string; value: string; onChange: (category: string) => void; id?: string }) {
  const library = useQuery({ queryKey: formQk.library(organizationId), queryFn: ({ signal }) => listForms(organizationId, signal) });
  // Custom stays open while typing, even when the typed name happens to match a preset.
  const [custom, setCustom] = useState<boolean | null>(null);

  if (library.isPending) return <Skeleton shape="block" height={72} />;
  if (library.isError) {
    return <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder="e.g. Conference, Music" autoComplete="off" />;
  }

  const presets = library.data.starters.map((starter) => ({ key: starter.key, name: starter.name }));
  const chosen = categoryKey(value);
  const isPreset = presets.some((preset) => preset.key === chosen);
  // Opened by a click, or by an event whose category isn't one of the presets.
  const customOpen = custom ?? Boolean(value.trim() && !isPreset);
  // What the chosen preset's form asks: the organization's own default for it, else the starter.
  const ownDefault = !customOpen ? library.data.forms.find((form) => form.default_for.includes(chosen)) : undefined;
  const starter = !customOpen ? library.data.starters.find((entry) => entry.key === chosen) : undefined;
  const form = ownDefault?.form ?? starter?.form ?? null;

  return (
    <div className="flex flex-col gap-3">
      <div id={id} role="group" aria-label="Category" className="flex flex-wrap gap-2">
        {presets.map((preset) => {
          const selected = !customOpen && preset.key === chosen;
          const Icon = ICONS[preset.key] ?? Tag;
          return (
            <Chip
              key={preset.key}
              selected={selected}
              onClick={() => {
                setCustom(false);
                onChange(selected ? "" : preset.name);
              }}
            >
              <Icon className="size-3.5 flex-none" aria-hidden="true" />
              {preset.name}
            </Chip>
          );
        })}
        <Chip
          selected={customOpen}
          onClick={() => {
            // Opening Custom starts from an empty name (and a blank form); clicking it again closes it.
            setCustom(!customOpen);
            onChange("");
          }}
        >
          <PenLine className="size-3.5 flex-none" aria-hidden="true" />
          Custom
        </Chip>
      </div>

      {customOpen ? (
        <div className="flex flex-col gap-1.5">
          <Input
            aria-label="Your own category"
            value={value}
            maxLength={80}
            autoFocus={custom === true}
            onChange={(e) => onChange(e.target.value)}
            placeholder="e.g. Book launch, Graduation"
            autoComplete="off"
          />
          <p className="type-body-sm m-0 text-text-soft">Your own category starts with a blank form: add the questions you need below.</p>
        </div>
      ) : (
        value.trim() &&
        form && (
          <p className="type-body-sm m-0 text-text-soft">
            {`${presets.find((preset) => preset.key === chosen)?.name ?? value.trim()} form${ownDefault ? ` (your default: ${ownDefault.name})` : ""}: ${formSummary(form).charAt(0).toLowerCase()}${formSummary(form).slice(1)}.`}
          </p>
        )
      )}
    </div>
  );
}
