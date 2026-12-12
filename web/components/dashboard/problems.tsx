"use client";

import { useState } from "react";
import { money } from "@/lib/agents";
import { RBI_BANK_RATE, lateInterest } from "@/lib/msme";

type Tab = "agents" | "market" | "orders" | "proof";
const PROBLEMS: { big: string; title: string; number: string; source: string; url: string; fix: string; show: string; tab: Tab }[] = [
  {
    big: "₹8.1 lakh cr",
    title: "Small businesses are paid late",
    number: "About ₹8.1 lakh crore is stuck in late payments to MSMEs.",
    source: "Economic Survey 2025-26, Business Standard",
    url: "https://www.business-standard.com/budget/news/delayed-payments-continue-to-hit-msmes-8-1-trillion-stuck-eco-survey-126012901139_1.html",
    fix: "The buyer's money is held before work starts and released after delivery.",
    show: "See held money",
    tab: "orders",
  },
  {
    big: "2.57 lakh",
    title: "Payment disputes drag on",
    number: "2,56,892 delayed-payment applications filed; 53,911 disposed of by councils (to 31 Dec 2025).",
    source: "Ministry of MSME Annual Report 2025-26",
    url: "https://www.msme.gov.in/static/uploads/2026/05/1bfda06b460e72543530b40817573495.pdf",
    fix: "Every step is chained by hashes. Download it and attach it to a complaint.",
    show: "Get the proof file",
    tab: "proof",
  },
  {
    big: "₹74,781 cr",
    title: "Fake firms and fake GST bills",
    number: "₹74,781 crore of fake input tax credit found in 30,162 cases in 2025-26.",
    source: "Rajya Sabha reply, July 2026",
    url: "https://the420.in/gst-fake-itc-fraud-detection-fy26-rajya-sabha/",
    fix: "A seller lists only after giving PAN with GSTIN or Udyam. The numbers must be well formed and match.",
    show: "See sellers",
    tab: "market",
  },
  {
    big: "100% advance",
    title: "Advance taken, goods never sent",
    number: "Even B2B marketplaces warn buyers about paying the full amount in advance.",
    source: "IndiaMART, January 2026",
    url: "https://corporate.indiamart.com/2026/01/07/dont-get-scammed-red-flags-for-online-buyers-on-b2b-platforms/",
    fix: "The seller gets no advance. The money waits until the goods arrive.",
    show: "See an order",
    tab: "orders",
  },
  {
    big: "Only 7%",
    title: "Small sellers are left out of new tools",
    number: "Only 7% of small businesses surveyed were exploring AI.",
    source: "PayNearby survey, BusinessWorld",
    url: "https://www.businessworld.in/article/only-7-msmes-using-ai-despite-broad-smartphone-upi-adoption-561271",
    fix: "Just speak, in Hindi or English. The seller gets an agent that bargains by the seller's own rules.",
    show: "Talk to the Guardian",
    tab: "agents",
  },
];

/** The problems in India this is built for, each with where it comes from and what the app does about it. */
export function Problems({ onTab }: { onTab: (tab: Tab) => void }) {
  const [amount, setAmount] = useState(500000);
  const [days, setDays] = useState(90);
  const field = "mt-1 w-full border-2 border-ink bg-paper px-3 py-2 text-base text-ink";
  return (
    <section aria-label="Problems we solve" className="space-y-4">
      <div data-guide="problems" className="border-2 border-ink bg-ink p-5 text-paper sm:p-7">
        <p className="font-mono text-[0.7rem] tracking-widest uppercase opacity-70">Built for India</p>
        <h2 className="mt-1 font-display text-3xl leading-tight font-semibold tracking-[-0.03em]">Five real problems. One agent that solves them.</h2>
      </div>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {PROBLEMS.map((p, i) => (
          <li key={p.title} className="guide-speak flex flex-col border-2 border-ink bg-paper-raised shadow-[5px_5px_0_0_var(--ink)] transition-transform duration-200 hover:-translate-y-1 hover:shadow-[7px_7px_0_0_var(--verified)]" style={{ animationDelay: `${i * 90}ms` }}>
            <div className="border-b-2 border-ink bg-[#e3f4ec] px-4 py-3">
              <p className="font-mono text-[0.68rem] text-ink-soft">PROBLEM {i + 1}</p>
              <p className="font-display text-3xl font-semibold tracking-[-0.03em] text-ink">{p.big}</p>
            </div>
            <div className="flex flex-1 flex-col p-4">
              <p className="font-display text-lg leading-snug font-semibold text-ink">{p.title}</p>
              <p className="mt-1.5 text-sm text-ink-soft">{p.number}</p>
              <a href={p.url} target="_blank" rel="noreferrer" className="mt-1 text-[0.7rem] text-ink-soft underline">{p.source}</a>
              <div className="mt-3 flex-1 border-l-4 border-verified pl-3">
                <p className="font-mono text-[0.65rem] text-verified uppercase">How we solve it</p>
                <p className="mt-0.5 text-sm font-medium text-ink">{p.fix}</p>
              </div>
              <button type="button" onClick={() => { onTab(p.tab); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="mt-4 self-start border-2 border-ink bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:bg-ink hover:text-paper">
                {p.show} →
              </button>
            </div>
          </li>
        ))}
        <li className="border-2 border-ink bg-paper-raised p-4 shadow-[5px_5px_0_0_var(--verified)]">
          <p className="font-display text-lg font-semibold text-ink">What late payment costs</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-xs text-ink-soft">Bill amount (₹)
              <input type="number" min={0} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className={field} />
            </label>
            <label className="text-xs text-ink-soft">Days late
              <input type="number" min={0} max={3650} value={days} onChange={(e) => setDays(Math.min(3650, Number(e.target.value)))} className={field} />
            </label>
          </div>
          <p className="mt-3 text-sm text-ink">The buyer legally owes about</p>
          <p className="font-display text-3xl font-semibold text-verified">₹{money(lateInterest(amount, days))}</p>
          <p className="mt-1 text-[0.7rem] text-ink-soft">
            Extra, as interest to a micro or small seller: three times the RBI bank rate ({RBI_BANK_RATE * 100}%), compounded monthly (MSMED Act). An estimate, not legal advice.
          </p>
        </li>
      </ul>
    </section>
  );
}
