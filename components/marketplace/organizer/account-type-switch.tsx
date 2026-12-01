"use client";

import type { Step } from "@/app/auth/steps";
import { SegmentedControl } from "@/components/ui/segmented-control";

const STEP_OF = { attendee: "sign-up", organizer: "organizer" } as const;
export type AccountType = keyof typeof STEP_OF;

/** The Attendee / Organizer tabs of creating an account: two screens of the sign-in page. */
export function AccountTypeSwitch({ value, go }: { value: AccountType; go: (step: Step) => void }) {
  return (
    <SegmentedControl
      block
      aria-label="Account type"
      options={[
        { value: "attendee", label: "Attendee" },
        { value: "organizer", label: "Organizer" },
      ]}
      value={value}
      onValueChange={(next) => {
        if (next !== value) go(STEP_OF[next as AccountType]);
      }}
    />
  );
}
