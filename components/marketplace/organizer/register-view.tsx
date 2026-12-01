"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { signOut, useSession } from "@/app/auth/session";
import type { Step } from "@/app/auth/steps";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { CheckIcon, ScheduleIcon, UserIcon } from "@/components/ui/icons";
import { Note } from "@/components/ui/note";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api-client";
import { describeApiError } from "@/lib/api/errors";
import { getMyApplication } from "@/lib/api/organizer-applications";
import type { MyApplication } from "@/lib/api/organizer-applications";
import { formatDate } from "@/lib/format";
import { AccountTypeSwitch } from "./account-type-switch";
import { ApplicationForm } from "./application-form";

/** Signing in from here comes back to the application. */
const SIGN_IN = `/auth?next=${encodeURIComponent("/auth?step=organizer")}`;

function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-label="Loading your application">
      <Skeleton shape="line" />
      <Skeleton shape="block" height={280} />
    </div>
  );
}

/** A sent application: waiting, approved, or rejected with the reason. `signedOut`: shown right after sending. */
function Status({ application, mobile, signedOut = false, onAgain }: { application: MyApplication; mobile: string; signedOut?: boolean; onAgain: () => void }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  if (application.status === "PENDING") {
    return (
      <EmptyState
        size="lg"
        tone="accent"
        icon={<ScheduleIcon />}
        title="We're reviewing your application"
        description={`${application.organization_name}, sent ${formatDate(application.created_at)}. We'll send an SMS to ${mobile} with the decision.${signedOut ? " You're signed out until then." : ""}`}
        actions={
          <Button asChild variant="secondary">
            <Link href="/">Go to the home page</Link>
          </Button>
        }
      />
    );
  }

  if (application.status === "APPROVED") {
    return (
      <EmptyState
        size="lg"
        tone="accent"
        icon={<CheckIcon />}
        title="You're approved"
        description={`${application.organization_name} is ready. Sign in again with the same mobile and your password to open your dashboard.`}
        actions={
          <Button
            loading={leaving}
            loadingLabel="Signing out"
            onClick={async () => {
              setLeaving(true);
              await signOut();
              router.push("/auth?next=/admin");
            }}
          >
            Sign in to your dashboard
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <EmptyState size="lg" tone="warning" icon={<UserIcon />} title="Your application wasn't approved" description={`${application.organization_name}. You can fix what's described below and apply again.`} />
      <Note className="mt-0">{application.review_note}</Note>
      <Button onClick={onAgain}>Apply again</Button>
    </div>
  );
}

type Sent = (application: MyApplication, mobile: string) => void;

/** Where a signed-in person's application stands, or the form when there is none to wait for. */
function Mine({ account, onSent }: { account: { id: string; name: string; mobile: string }; onSent: Sent }) {
  const [state, setState] = useState<{ application: MyApplication | null } | { error: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [again, setAgain] = useState(false);
  const owner = account.id;

  useEffect(() => {
    const controller = new AbortController();
    getMyApplication(controller.signal)
      .then((application) => setState({ application }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ error: error instanceof ApiError && error.code === "route_not_found" ? "Applications aren't open yet. Try again later." : describeApiError(error, "application") });
      });
    return () => controller.abort();
  }, [owner, attempt]);

  if (!state) return <Loading />;
  if ("error" in state) {
    return (
      <EmptyState
        tone="danger"
        title="We couldn't open your application"
        description={state.error}
        actions={
          <Button
            onClick={() => {
              setState(null);
              setAttempt((a) => a + 1);
            }}
          >
            Try again
          </Button>
        }
      />
    );
  }

  const { application } = state;
  if (!application || (application.status === "REJECTED" && again)) {
    return <ApplicationForm account={account} onSent={onSent} />;
  }
  return <Status application={application} mobile={account.mobile} onAgain={() => setAgain(true)} />;
}

/** Someone who came without signing in: the form straight away. It keeps its place when it signs them in. */
function Visitor({ go, onSent }: { go: (step: Step) => void; onSent: Sent }) {
  const session = useSession();
  return (
    <div className="flex flex-col gap-4">
      {/* Once the form has signed them in there is nothing to switch to. */}
      {!session && (
        <>
          <AccountTypeSwitch value="organizer" go={go} />
          <p className="m-0 type-body-sm text-text-soft">
            Already applied?{" "}
            <Link href={SIGN_IN} className="font-semibold text-accent-text underline">
              Sign in to see your application
            </Link>
          </p>
        </>
      )}
      <ApplicationForm onSent={onSent} />
    </div>
  );
}

/**
 * Becoming an organizer. It uses the Cheche account people buy tickets with (a mobile confirmed by SMS), so there is
 * no second password; after approval the same account signs in to the dashboard. Sending signs them out, so nobody
 * mistakes a waiting application for an organizer sign-in.
 */
export function OrganizerRegisterView({ go }: { go: (step: Step) => void }) {
  const session = useSession();
  // Decided once, on arrival: signing in from inside the form mustn't replace it half-way.
  const [visitor, setVisitor] = useState(false);
  if (session === null && !visitor) setVisitor(true);
  // Kept here so that signing out doesn't bring the empty form back.
  const [sent, setSent] = useState<{ application: MyApplication; mobile: string } | null>(null);

  function onSent(application: MyApplication, mobile: string) {
    setSent({ application, mobile });
    void signOut();
  }

  if (sent) return <Status {...sent} signedOut onAgain={() => setSent(null)} />;
  if (session === undefined) return <Loading />;
  if (session?.kind === "staff") {
    return (
      <EmptyState
        size="lg"
        icon={<UserIcon />}
        title="You're already signed in as staff"
        description="This account works for an organization or the platform. To apply for a new organizer, sign out and use a different mobile."
        actions={
          <Button asChild>
            <Link href="/admin">Open the dashboard</Link>
          </Button>
        }
      />
    );
  }
  if (visitor || !session) return <Visitor go={go} onSent={onSent} />;
  return <Mine key={session.account.id} account={{ id: session.account.id, name: session.name, mobile: session.phone }} onSent={onSent} />;
}
