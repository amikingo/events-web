import type { Metadata } from "next";
import { ReceiptView } from "@/components/marketplace/public/receipt-view";
import { Container } from "@/components/marketplace/section";

type Params = Promise<{ reference: string }>;

export const metadata: Metadata = { title: "Your receipt", robots: { index: false } };

/** The receipt link in the order SMS: `/r/{reference}#{key}`. The browser reads the key and asks for the receipt. */
export default async function ReceiptPage({ params }: { params: Params }) {
  const { reference } = await params;
  return (
    <Container className="max-w-[560px] py-10">
      <ReceiptView reference={decodeURIComponent(reference)} />
    </Container>
  );
}
