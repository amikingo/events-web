"use client";

import { AuthCard } from "@/app/auth/shared";
import type { StepProps } from "@/app/auth/shared";
import { OrganizerRegisterView } from "@/components/marketplace/organizer/register-view";

/** The Organizer tab of creating an account: the application, or where it stands. */
export function OrganizerStep({ go }: StepProps) {
  return (
    <AuthCard title="Become an organizer" description="We review each application before you can sell tickets." onBack={() => go("sign-in")} backLabel="Back to sign in">
      <OrganizerRegisterView go={go} />
    </AuthCard>
  );
}
