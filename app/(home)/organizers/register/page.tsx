import { redirect } from "next/navigation";

/** The application is the Organizer tab of the sign-in page; this address stays, as the rejection SMS links to it. */
export default function OrganizerRegisterPage() {
  redirect("/auth?step=organizer");
}
