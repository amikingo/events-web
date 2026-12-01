import type { Metadata } from "next";
import { Container } from "@/components/marketplace/section";
import { TicketPassView } from "@/components/marketplace/public/ticket-pass-view";

type Params = Promise<{ code: string }>;

// The address holds a ticket's code, so it's never indexed or passed on to another site as the referrer.
export const metadata: Metadata = { title: "Your ticket", robots: { index: false }, referrer: "no-referrer" };

/** The page a ticket's QR link opens: `/t/{code}`. The browser asks for that one pass. */
export default async function TicketPassPage({ params }: { params: Params }) {
  const { code } = await params;
  return (
    <Container className="max-w-[720px] py-10">
      <TicketPassView code={decodeURIComponent(code).toUpperCase()} />
    </Container>
  );
}
