import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyPage } from "@/components/verify-page";

export const metadata: Metadata = {
  title: "Verify a record — ProofPay",
  description: "Check in your own browser that an order's record was not changed after the fact.",
  robots: { index: false, follow: false },
};

export default function Verify() {
  // The token is read in the browser from the address, so the page itself stays static.
  return (
    <Suspense fallback={<p className="px-6 py-24 text-center font-mono text-sm text-ink-soft">Loading the record…</p>}>
      <VerifyPage />
    </Suspense>
  );
}
