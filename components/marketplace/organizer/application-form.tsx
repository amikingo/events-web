"use client";

import { Banknote } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { attendeeAuth } from "@/app/auth/attendee/attendee-auth-service";
import { OTPVerification } from "@/app/auth/attendee/otp-verification";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Chip } from "@/components/ui/chip";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Field } from "@/components/ui/field";
import { FileUpload } from "@/components/ui/file-upload";
import { Input } from "@/components/ui/input";
import { ModalSteps } from "@/components/ui/modal";
import { PasswordInput } from "@/components/ui/password-input";
import { PhoneInput } from "@/components/ui/phone-input";
import { RecordHeading, RecordKv } from "@/components/ui/record-view";
import { Select } from "@/components/ui/select";
import { TextLink } from "@/components/ui/text-link";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api-client";
import { describeApiError, guestAuthMessage } from "@/lib/api/errors";
import { getMyApplication, sendApplication, uploadDocument } from "@/lib/api/organizer-applications";
import type { EventsRun, MyApplication, OrganizerType, SocialLinks, TypicalAttendance } from "@/lib/api/organizer-applications";
import { ATTENDANCE, DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES, EVENTS_RUN, ORGANIZER_TYPES, SOCIAL_FIELDS, TERMS, TERMS_VERSION, categoryName, fileSize, labelOf } from "@/lib/organizer-application";
import { phoneDigits, validatePhone } from "@/lib/marketplace/validation";
import { CATEGORIES } from "@/mocks/marketplace/reference";

export const STEP_NAMES = ["Profile", "Business", "Experience", "Preferences", "Agreement"];

const START = {
  // The Cheche account, asked only of someone who isn't signed in.
  firstName: "",
  middleName: "",
  lastName: "",
  mobile: "",
  password: "",
  email: "",
  organizationName: "",
  organizerType: "" as OrganizerType | "",
  description: "",
  website: "",
  facebook: "",
  instagram: "",
  telegram: "",
  tiktok: "",
  tin: "",
  city: "",
  address: "",
  contactRole: "",
  eventsRun: "" as EventsRun | "",
  attendance: "" as TypicalAttendance | "",
  experience: "",
  categories: [] as string[],
  bankName: "",
  accountName: "",
  accountNumber: "",
  accepted: false,
};
type Values = typeof START;
/** `licence` is the file, which isn't one of the typed values. */
type Errors = Partial<Record<keyof Values | "licence", string>>;

/** The account details and the bank account are never kept in the browser. */
const NOT_KEPT: (keyof Values)[] = ["firstName", "middleName", "lastName", "mobile", "password", "bankName", "accountName", "accountNumber", "accepted"];
/** The draft of someone not signed in yet; it follows them if they sign in on the way. */
const VISITOR = "visitor";
const draftKey = (owner: string) => `organizer-application:${owner}`;

/** What was typed before a reload, in this tab only. */
function readDraft(owner: string): Values {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey(owner)) ?? sessionStorage.getItem(draftKey(VISITOR)) ?? "null") as Partial<Values> | null;
    return saved ? { ...START, ...saved, categories: Array.isArray(saved.categories) ? saved.categories : [] } : START;
  } catch {
    return START;
  }
}

const digits = (text: string) => text.replace(/[\s-]/g, "");

/** `newcomer`: not signed in, so step 1 also asks for the account's details. */
function check(step: number, v: Values, newcomer: boolean): Errors {
  const e: Errors = {};
  if (step === 1) {
    if (newcomer) {
      if (!v.firstName.trim()) e.firstName = "Enter your first name.";
      if (!v.middleName.trim()) e.middleName = "Enter your middle name (your father's name).";
      if (!v.lastName.trim()) e.lastName = "Enter your last name.";
      e.mobile = validatePhone(v.mobile);
      if (!e.mobile) delete e.mobile;
      if (!v.password.trim()) e.password = "Choose a password, or type your account's password.";
    }
    if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = "Enter an email like name@example.com, or leave it empty.";
    if (!v.organizationName.trim()) e.organizationName = "Enter your organization or brand name.";
    if (!v.organizerType) e.organizerType = "Choose what kind of organizer you are.";
  }
  if (step === 2) {
    if (!v.city.trim()) e.city = "Enter the city you work in.";
    if (v.bankName.trim() || v.accountName.trim() || v.accountNumber.trim()) {
      if (!v.accountName.trim()) e.accountName = "Enter the account holder, or clear all three bank fields.";
      if (!v.bankName.trim()) e.bankName = "Enter the bank, or clear all three bank fields.";
      if (!/^[0-9]{6,30}$/.test(digits(v.accountNumber))) e.accountNumber = "Enter 6 to 30 digits, or clear all three bank fields.";
    }
  }
  if (step === 3) {
    if (!v.eventsRun) e.eventsRun = "Choose how many events you have run.";
    if (!v.attendance) e.attendance = "Choose your usual crowd size.";
  }
  if (step === 4 && v.categories.length === 0) e.categories = "Choose at least one kind of event.";
  if (step === 5 && !v.accepted) e.accepted = "Tick the box to send your application.";
  return e;
}

/** The API's field names, so its refusals land on the right box and step. */
const API_FIELDS: Record<string, [keyof Errors, number]> = {
  "body.first_name": ["firstName", 1],
  "body.middle_name": ["middleName", 1],
  "body.last_name": ["lastName", 1],
  "body.mobile": ["mobile", 1],
  "body.password": ["password", 1],
  "body.email": ["email", 1],
  "body.organization_name": ["organizationName", 1],
  "body.organizer_type": ["organizerType", 1],
  "body.description": ["description", 1],
  "body.city": ["city", 2],
  "body.address": ["address", 2],
  "body.contact_role": ["contactRole", 2],
  "body.document_id": ["licence", 2],
  "body.tin": ["tin", 2],
  "body.experience": ["experience", 3],
  "body.categories": ["categories", 4],
  "body.payout.bank_name": ["bankName", 2],
  "body.payout.account_name": ["accountName", 2],
  "body.payout.account_number": ["accountNumber", 2],
};

interface ApplicationFormProps {
  /** The signed-in Cheche account. Without one, step 1 asks for the details and the form creates it on sending. */
  account?: { id: string; name: string; mobile: string };
  /** `mobile`: where the decision SMS will go. */
  onSent: (application: MyApplication, mobile: string) => void;
}

/**
 * The five steps of an organizer application. Each step is checked before the next opens. Someone not signed in fills
 * them in first: sending creates their Cheche account (confirmed by an SMS code), or signs in to the one they have.
 */
export function ApplicationForm({ account, onSent }: ApplicationFormProps) {
  const owner = account?.id ?? VISITOR;
  // Set once this form has signed the person in, so a second try doesn't create the account again.
  const [signedIn, setSignedIn] = useState(false);
  const [verifying, setVerifying] = useState<string | null>(null);
  const newcomer = !account && !signedIn;
  const [takenMobile, setTakenMobile] = useState(false);
  // Kept in this form only: a reload forgets it, and it is uploaded when the application is sent.
  const [licence, setLicence] = useState<File | null>(null);
  // The account a code was already sent for: sending again goes back to the code, not a second sign-up.
  const started = useRef<{ mobile: string; password: string } | null>(null);
  const [values, setValues] = useState<Values>(() => readDraft(owner));
  // Step 1's extras stay folded away until asked for, or when there is already something in them.
  const [extras, setExtras] = useState(() => Boolean(values.email || values.description || SOCIAL_FIELDS.some(({ key }) => values[key])));
  const [errors, setErrors] = useState<Errors>({});
  const [step, setStep] = useState(1);
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    try {
      const kept = Object.fromEntries(Object.entries(values).filter(([key]) => !NOT_KEPT.includes(key as keyof Values)));
      sessionStorage.setItem(draftKey(owner), JSON.stringify(kept));
    } catch {
      // Without storage the form still works; only a reload forgets it.
    }
  }, [owner, values]);

  // A new step starts at its title, for the eye and for screen readers.
  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus();
  }, [step]);

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  }

  /** Takes the licence, or says why not. */
  function chooseLicence(files: File[]): string | void {
    const file = files[0]!;
    if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) return "Choose a PDF, JPG or PNG file";
    if (file.size > DOCUMENT_MAX_BYTES) return "That file is over 5 MB";
    setLicence(file);
    setErrors((e) => ({ ...e, licence: undefined }));
  }

  function go(next: number) {
    moved.current = true;
    setFailure(undefined);
    setStep(next);
  }

  const payoutGiven = Boolean(values.bankName.trim() && values.accountName.trim() && values.accountNumber.trim());

  const e164 = () => `+251${phoneDigits(values.mobile)}`;
  const fullName = [values.firstName, values.middleName, values.lastName].map((part) => part.trim()).filter(Boolean).join(" ");

  /** A refusal that names a field goes back to its step; anything else shows above the form. */
  function refused(error: unknown, message: string) {
    setSending(false);
    const issues = error instanceof ApiError ? (error.details as { issues?: { path?: string; message?: string }[] } | undefined)?.issues : undefined;
    const issue = issues?.find((i) => API_FIELDS[i.path ?? ""]);
    if (!issue) return setFailure(message);
    const [field, at] = API_FIELDS[issue.path!]!;
    go(at);
    setErrors({ [field]: issue.message ?? "Check this value." });
  }

  /**
   * Makes sure there is a signed-in account to send from. True when ready; false when a code must be typed first or
   * something needs fixing.
   */
  async function enter(): Promise<boolean> {
    const mobile = e164();
    if (started.current?.mobile === mobile) {
      setSending(false);
      if (started.current.password === values.password) {
        setVerifying(mobile);
      } else {
        go(1);
        setErrors({ password: "A code was sent for this mobile with a different password. Type that one, or use another mobile." });
      }
      return false;
    }
    try {
      await attendeeAuth.signUp({
        first_name: values.firstName.trim(),
        middle_name: values.middleName.trim(),
        last_name: values.lastName.trim(),
        mobile,
        password: values.password,
      });
      started.current = { mobile, password: values.password };
      setSending(false);
      setVerifying(mobile);
      return false;
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "account_exists") {
        refused(error, guestAuthMessage(error));
        return false;
      }
    }
    // They have an account already: the password they typed signs them in.
    try {
      await attendeeAuth.loginWithPassword(mobile, values.password);
      setSignedIn(true);
      return true;
    } catch (error) {
      setSending(false);
      if (!(error instanceof ApiError) || error.code !== "invalid_credentials") {
        setFailure(guestAuthMessage(error));
        return false;
      }
      go(1);
      setTakenMobile(true);
      setErrors({ password: "This mobile already has a Cheche account. Type that account's password." });
      return false;
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const found = check(step, values, newcomer);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (step < STEP_NAMES.length) return go(step + 1);
    // Everything once more: a reload may have cleared a later step.
    for (let s = 1; s < STEP_NAMES.length; s++) {
      const missing = check(s, values, newcomer);
      if (Object.keys(missing).length > 0) {
        setErrors(missing);
        return go(s);
      }
    }

    setSending(true);
    setFailure(undefined);
    if (newcomer && !(await enter())) return;
    await send(!account);
  }

  /** Sends the application from the signed-in account. */
  async function send(checkFirst: boolean) {
    setSending(true);
    setFailure(undefined);
    const text = (value: string) => value.trim() || null;
    try {
      // An account that signed in just now may have applied before: show that instead of sending twice.
      const before = checkFirst ? await getMyApplication() : null;
      if (before && before.status !== "REJECTED") return finish(before);
      let documentId: string | undefined;
      if (licence) {
        try {
          documentId = (await uploadDocument(licence)).id;
        } catch (error) {
          if (!(error instanceof ApiError) || !["unsupported_file_type", "payload_too_large"].includes(error.code)) throw error;
          setSending(false);
          go(2);
          setErrors({ licence: error.code === "payload_too_large" ? "That file is over 5 MB. Choose a smaller one." : "That file isn't a real PDF, JPG or PNG. Choose another." });
          return;
        }
      }
      const sent = await sendApplication({
        email: text(values.email),
        organization_name: values.organizationName.trim(),
        organizer_type: values.organizerType as OrganizerType,
        description: text(values.description),
        social_links: Object.fromEntries(SOCIAL_FIELDS.map(({ key }) => [key, values[key].trim()]).filter(([, value]) => value)) as SocialLinks,
        trade_license_number: null,
        tin: text(values.tin),
        city: values.city.trim(),
        address: text(values.address),
        contact_role: text(values.contactRole),
        ...(documentId ? { document_id: documentId } : {}),
        events_run: values.eventsRun as EventsRun,
        typical_attendance: values.attendance as TypicalAttendance,
        experience: text(values.experience),
        categories: values.categories,
        ...(payoutGiven ? { payout: { bank_name: values.bankName.trim(), account_name: values.accountName.trim(), account_number: digits(values.accountNumber) } } : {}),
        terms_version: TERMS_VERSION,
        accept_terms: true,
      });
      finish(sent);
    } catch (error) {
      refused(error, error instanceof ApiError && error.code === "route_not_found" ? "Applications aren't open yet. Try again later." : describeApiError(error, "application"));
    }
  }

  function finish(application: MyApplication) {
    try {
      sessionStorage.removeItem(draftKey(owner));
      sessionStorage.removeItem(draftKey(VISITOR));
    } catch {
      // Nothing to forget.
    }
    onSent(application, account?.mobile ?? e164());
  }

  const input = (key: "firstName" | "middleName" | "lastName" | "email" | "organizationName" | "tin" | "city" | "address" | "contactRole" | "bankName" | "accountName" | "accountNumber", label: string, placeholder: string, options: { required?: boolean; hint?: string; type?: string; inputMode?: "numeric" } = {}) => (
    <Field label={label} htmlFor={`oa-${key}`} required={options.required} hint={options.hint} error={errors[key]}>
      <Input id={`oa-${key}`} type={options.type} inputMode={options.inputMode} value={values[key]} error={!!errors[key]} placeholder={placeholder} autoComplete="off" onChange={(e) => set(key, e.target.value)} />
    </Field>
  );

  const title = ["Your profile", "Your business", "Your experience", "Your preferences", "Check and agree"][step - 1]!;
  const choiceError = (message?: string) => message && <span className="type-body-sm text-danger-text">{message}</span>;

  if (verifying) {
    return (
      <div className="mx-auto flex w-full max-w-[420px] flex-col gap-4 py-4">
        <h2 className="m-0 type-h2 text-text">Check your phone</h2>
        <p className="m-0 type-body-sm text-text-soft">The code creates your account and sends your application.</p>
        <OTPVerification
          mobile={verifying}
          onVerify={async (otp) => {
            await attendeeAuth.confirmSignUp({ mobile: verifying, otp, password: values.password });
            setSignedIn(true);
            setVerifying(null);
            void send(false);
          }}
          onResend={async () => {
            await attendeeAuth.resendCode(verifying);
          }}
        />
        <TextLink soft className="self-start" onClick={() => setVerifying(null)}>
          Change my details
        </TextLink>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <ModalSteps steps={STEP_NAMES} current={step} className="border-b border-border px-0 pb-4 pt-0 max-md:[&_li>span>span:last-child]:sr-only max-sm:[&_li>span[aria-hidden]]:mx-1.5" />
      <form onSubmit={submit} noValidate className="flex flex-col gap-4 pt-4">
        {/* The stepper names the step on screen; this says it to screen readers as it changes. */}
        <h2 ref={heading} tabIndex={-1} className="sr-only">
          {title}
        </h2>
        {failure && <ErrorBanner>{failure}</ErrorBanner>}

        {step === 1 && (
          <>
            {newcomer ? (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {input("firstName", "First name", "e.g. Hana", { required: true })}
                  {input("middleName", "Middle name", "Father's name", { required: true })}
                  {input("lastName", "Last name", "e.g. Alemu", { required: true })}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Mobile number" htmlFor="oa-mobile" required error={errors.mobile} hint="We'll text a code to confirm it.">
                    <PhoneInput id="oa-mobile" value={values.mobile} error={!!errors.mobile} onValueChange={(v) => set("mobile", v)} />
                  </Field>
                  <Field label="Password" htmlFor="oa-password" required error={errors.password} hint="For signing in to your dashboard.">
                    <PasswordInput id="oa-password" autoComplete="new-password" value={values.password} error={!!errors.password} onValueChange={(v) => set("password", v)} />
                  </Field>
                </div>
                {takenMobile && (
                  <p className="m-0 type-body-sm text-text-soft">
                    Forgot it?{" "}
                    <Link href={`/auth?next=${encodeURIComponent("/auth?step=organizer")}`} className="font-semibold text-accent-text underline">
                      Sign in with an SMS code
                    </Link>
                    , and your answers will be here.
                  </p>
                )}
              </>
            ) : (
              <div className="rounded-md border border-border bg-surface-2 px-4 py-3">
                <RecordKv items={[{ label: "Your name", value: account?.name ?? fullName }, { label: "Mobile", value: account?.mobile ?? e164() }]} />
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {input("organizationName", "Organization or brand name", "e.g. Selam Events", { required: true })}
              <Field label="Type of organizer" htmlFor="oa-type" required error={errors.organizerType}>
                <Select id="oa-type" options={ORGANIZER_TYPES} value={values.organizerType} placeholder="Choose a type" onValueChange={(v) => set("organizerType", v as OrganizerType)} />
              </Field>
            </div>
            {extras || errors.email || errors.description ? (
              <>
                {input("email", "Email (optional)", "name@example.com", { type: "email" })}
                <Field label="About your organization (optional)" htmlFor="oa-description" error={errors.description}>
                  <Textarea id="oa-description" rows={2} maxLength={4000} value={values.description} placeholder="What you do, in a sentence or two." onChange={(e) => set("description", e.target.value)} />
                </Field>
                <div className="flex flex-col gap-3">
                  <RecordHeading>Social links (optional)</RecordHeading>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {SOCIAL_FIELDS.map((social) => (
                      <Field key={social.key} label={social.label} htmlFor={`oa-${social.key}`}>
                        <Input id={`oa-${social.key}`} maxLength={255} value={values[social.key]} placeholder={social.placeholder} autoComplete="off" onChange={(e) => set(social.key, e.target.value)} />
                      </Field>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <TextLink className="self-start whitespace-normal text-left" onClick={() => setExtras(true)}>
                + Add email, description or social links (optional)
              </TextLink>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <p className="m-0 type-body-sm text-text-soft">Help us check your business and set up payouts.</p>
            <div className="grid grid-cols-1 items-start gap-5 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <RecordHeading>Business licence (optional)</RecordHeading>
                  <FileUpload
                    multiple={false}
                    accept={DOCUMENT_ACCEPT}
                    title="Upload your business licence"
                    hint="PDF, JPG or PNG up to 5 MB"
                    items={licence ? [{ id: "licence", name: licence.name, size: fileSize(licence.size), status: "done", progress: 100, image: licence.type.startsWith("image/") }] : []}
                    onFiles={chooseLicence}
                    onRetry={() => undefined}
                    onRemove={() => setLicence(null)}
                  />
                  {choiceError(errors.licence)}
                </div>
                {input("tin", "TIN number (optional)", "Enter TIN number")}
                {input("city", "City", "e.g. Addis Ababa", { required: true })}
                {input("address", "Business address (optional)", "Registered address")}
              </div>
              <div className="flex min-w-0 flex-col gap-4">
                <div className="flex flex-col gap-4 rounded-md border border-border p-4">
                  <div className="flex flex-col gap-1">
                    <h3 className="m-0 flex items-center gap-2 type-h3 text-text">
                      <Banknote aria-hidden="true" className="size-5 text-accent" />
                      Payout information
                    </h3>
                    <p className="m-0 type-body-sm text-text-faint">Optional. Only the platform team sees it.</p>
                  </div>
                  {input("accountName", "Bank account holder", "Name on account")}
                  {input("bankName", "Bank name", "e.g. CBE, Dashen")}
                  {input("accountNumber", "Account number", "0000 0000 0000", { inputMode: "numeric" })}
                </div>
                {input("contactRole", "Contact person's role (optional)", "e.g. Manager, Founder")}
              </div>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Events you have run" htmlFor="oa-events" required error={errors.eventsRun}>
                <Select id="oa-events" options={EVENTS_RUN} value={values.eventsRun} placeholder="Choose a number" onValueChange={(v) => set("eventsRun", v as EventsRun)} />
              </Field>
              <Field label="Usual crowd size" htmlFor="oa-attendance" required error={errors.attendance}>
                <Select id="oa-attendance" options={ATTENDANCE} value={values.attendance} placeholder="Choose a size" onValueChange={(v) => set("attendance", v as TypicalAttendance)} />
              </Field>
            </div>
            <Field label="Past events (optional)" htmlFor="oa-experience" error={errors.experience}>
              <Textarea id="oa-experience" rows={3} maxLength={4000} value={values.experience} placeholder="Names, places or dates of events you're proud of." onChange={(e) => set("experience", e.target.value)} />
            </Field>
          </>
        )}

        {step === 4 && (
          <>
            <Field label="Kinds of events" required>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((category) => {
                  const on = values.categories.includes(category.id);
                  return (
                    <Chip key={category.id} selected={on} onClick={() => set("categories", on ? values.categories.filter((c) => c !== category.id) : [...values.categories, category.id])}>
                      {category.name}
                    </Chip>
                  );
                })}
              </div>
              {choiceError(errors.categories)}
            </Field>
          </>
        )}

        {step === 5 && (
          <>
            {/* One line for each step: what was answered, and a way back to it. */}
            <ul className="m-0 flex list-none flex-col divide-y divide-border rounded-md border border-border p-0">
              {[
                [values.organizationName, values.organizerType && labelOf(ORGANIZER_TYPES, values.organizerType), account?.name ?? fullName, account?.mobile ?? e164(), values.email],
                [
                  values.city,
                  values.address,
                  values.tin && `TIN ${values.tin}`,
                  values.contactRole,
                  licence ? `Licence: ${licence.name}` : "No licence",
                  payoutGiven ? `${values.bankName}, account ending ${digits(values.accountNumber).slice(-4)}` : "No bank account",
                ],
                [values.eventsRun && `Events run: ${labelOf(EVENTS_RUN, values.eventsRun)}`, values.attendance && labelOf(ATTENDANCE, values.attendance)],
                [values.categories.map(categoryName).join(", ")],
              ].map((answers, i) => (
                <li key={STEP_NAMES[i]} className="flex flex-wrap items-baseline gap-x-3 px-3 py-2 sm:flex-nowrap">
                  <span className="type-label text-text-faint sm:w-24 sm:flex-none">{STEP_NAMES[i]}</span>
                  <span className="order-last w-full break-words type-body-sm text-text sm:order-none sm:w-auto sm:min-w-0 sm:flex-1">{answers.filter(Boolean).join(" · ")}</span>
                  <TextLink className="ml-auto" disabled={sending} aria-label={`Change ${STEP_NAMES[i]}`} onClick={() => go(i + 1)}>
                    Change
                  </TextLink>
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-3">
              <ul className="m-0 flex list-disc flex-col gap-1 pl-5 type-body-sm text-text-soft">
                {TERMS.map((term) => (
                  <li key={term}>{term}</li>
                ))}
              </ul>
              <Checkbox checked={values.accepted} onCheckedChange={(on) => set("accepted", on)} label={newcomer ? "I agree to these terms, and to the terms of use and privacy notice" : "I agree to these terms"} />
              {choiceError(errors.accepted)}
            </div>
          </>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
          <Button type="button" variant="secondary" disabled={step === 1 || sending} onClick={() => go(step - 1)}>
            Back
          </Button>
          <span className="type-body-sm text-text-faint max-[360px]:sr-only">{`Step ${step} of ${STEP_NAMES.length}`}</span>
          <Button type="submit" loading={sending} loadingLabel="Sending">
            {step === STEP_NAMES.length ? "Send application" : "Continue"}
          </Button>
        </div>
      </form>
    </div>
  );
}
