import type { Metadata } from "next";
import Link from "next/link";
import { DoodleField } from "@/components/doodle-field";
import { GuardianBot } from "@/components/guardian-bot";
import { WelcomeGuide } from "@/components/welcome-guide";
import { WelcomeWizard } from "@/components/welcome-wizard";

export const metadata: Metadata = {
  title: "Welcome — ProofPay",
  description: "Connect a wallet and tell us who you are. Testnet demo.",
};

export default function Welcome() {
  return (
    <>
      <div aria-hidden="true" className="grid-bg pointer-events-none fixed inset-0 -z-10" />
      <div aria-hidden="true" className="wipe-in pointer-events-none fixed inset-0 z-[100] bg-ink" />
      <header className="welcome-fade flex items-center justify-between px-6 py-5 sm:px-10">
        <div className="flex items-center gap-5">
          <Link href="/" className="font-display text-2xl leading-none font-semibold tracking-[-0.035em] text-ink">
            ProofPay
          </Link>
          <Link href="/" className="text-sm text-ink-soft underline">
            ← Back to site
          </Link>
        </div>
        <span className="border border-line px-2.5 py-1 font-mono text-[0.7rem] text-ink-soft">
          TESTNET · Base Sepolia · DemoINR (simulated rupees) has no value
        </span>
      </header>
      <main className="welcome-rise flex min-h-[calc(100svh-5rem)] items-center justify-center px-6 pb-16 lg:justify-start lg:pl-[6vw]">
        <WelcomeWizard />
      </main>
      {/* Outside <main>: its entrance animation uses a transform, which would pin these to the page instead of the window. */}
      <GuardianBot />
      <DoodleField />
      <WelcomeGuide />
    </>
  );
}
