import type { Metadata } from "next";
import { ReceiptView } from "@/components/marketplace/public/receipt-view";
import { Container } from "@/components/marketplace/section";

type Params = Promise<{ reference: string }>;
type Search = Promise<{ k?: string | string[] }>;

// The address holds the receipt's key, so it is never passed on to another site as the referrer.
export const metadata: Metadata = { title: "Your receipt", robots: { index: false }, referrer: "no-referrer" };

/** The receipt link in the order SMS: `/r/{reference}?k={key}`. The browser asks for the receipt with the key. */
export default async function ReceiptPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { reference } = await params;
  const { k } = await searchParams;
  return (
    <Container className="max-w-[560px] py-10">
      <ReceiptView reference={decodeURIComponent(reference)} receiptKey={typeof k === "string" ? k : ""} />
    </Container>
  );
}
