"use client";

import { useEffect, useRef } from "react";
import { GuardianBot } from "@/components/guardian-bot";

const DIFFERENT: [string, string][] = [
  ["Others help you find a seller", "We find, bargain, order and keep the proof"],
  ["A chatbot answers questions", "Your agent talks to sellers' agents and closes the deal"],
  ["AI is trusted with the money", "Fixed rules and your signed limits decide; AI cannot loosen them"],
  ["Pay first, then hope", "Money is held until the work arrives"],
  ["Records can be edited", "Each step is chained by hashes, so changes show"],
];
const ADVANTAGES: [string, string][] = [
  ["Saves money", "Three sellers bargained at once"],
  ["Saves time", "Seconds instead of days of calls"],
  ["Protects money", "No advance to the seller, hard spending limit"],
  ["Helps sellers", "Their own agent, their own rules, payment already held"],
  ["Easy to use", "Speak in Hindi or English"],
];

/** The closing card: the problem, how this solves it, and why it is different. */
export function Finale({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    close.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Why ProofPay is different" data-lenis-prevent className="guide-curtain fixed inset-0 z-[98] overflow-y-auto p-4 sm:p-8">
      <div className="guide-speak sketch-card mx-auto w-full max-w-4xl bg-paper-raised">
        <div className="flex items-center gap-4 border-b-2 border-ink bg-ink p-5 text-paper">
          <GuardianBot className="pointer-events-none aspect-[560/720] h-24 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[0.7rem] tracking-widest uppercase opacity-70">ProofPay</p>
            <h2 className="font-display text-2xl leading-tight font-semibold sm:text-3xl">Your agent can spend. Only the way you allowed.</h2>
          </div>
          <button ref={close} type="button" aria-label="Close" onClick={onClose} className="self-start text-xl">✕</button>
        </div>

        <div className="space-y-6 p-5 sm:p-7">
          <p className="text-base text-ink">
            <strong>The problem:</strong> in India, small businesses are paid late, buyers lose advances, fake firms bill for nothing, and disputes drag on. Now AI agents are starting to spend money too.
          </p>

          <div>
            <h3 className="font-display text-xl font-semibold text-ink">Why we are different</h3>
            <ul className="mt-2 space-y-2">
              {DIFFERENT.map(([them, us]) => (
                <li key={them} className="grid gap-1 border-2 border-ink sm:grid-cols-2">
                  <p className="bg-paper p-2.5 text-sm text-ink-soft">✕ {them}</p>
                  <p className="bg-[#e3f4ec] p-2.5 text-sm font-semibold text-ink">✓ {us}</p>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-display text-xl font-semibold text-ink">What you get</h3>
            <ul className="mt-2 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {ADVANTAGES.map(([k, v]) => (
                <li key={k} className="border-2 border-ink p-3 shadow-[3px_3px_0_0_var(--verified)]">
                  <p className="text-sm font-semibold text-ink">{k}</p>
                  <p className="mt-1 text-xs text-ink-soft">{v}</p>
                </li>
              ))}
            </ul>
          </div>

          <button type="button" onClick={onClose} className="w-full border-2 border-ink bg-verified px-4 py-3 text-base font-semibold text-paper">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
