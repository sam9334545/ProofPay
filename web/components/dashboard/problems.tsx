"use client";

import { useState, type ReactNode } from "react";
import { money } from "@/lib/agents";
import { checkGstin } from "@/lib/gstin";
import { api } from "@/lib/market-client";
import type { EventRec, Order } from "@/lib/market";
import { lateInterest } from "@/lib/msme";
import { WARNING_SIGNS, complaintDraft, dealRisk, reminderLetter } from "@/lib/solve";

/* Sourced facts about each problem. */
const PROBLEMS: { big: string; title: string; number: string; source: string; url: string }[] = [
  {
    big: "₹8.1 lakh cr",
    title: "Small businesses are paid late",
    number: "About ₹8.1 lakh crore is stuck in late payments to MSMEs.",
    source: "Economic Survey 2025-26, Business Standard",
    url: "https://www.business-standard.com/budget/news/delayed-payments-continue-to-hit-msmes-8-1-trillion-stuck-eco-survey-126012901139_1.html",
  },
  {
    big: "2.57 lakh",
    title: "Payment disputes drag on",
    number: "2,56,892 delayed-payment applications filed; 53,911 disposed of by councils (to 31 Dec 2025).",
    source: "Ministry of MSME Annual Report 2025-26",
    url: "https://www.msme.gov.in/static/uploads/2026/05/1bfda06b460e72543530b40817573495.pdf",
  },
  {
    big: "₹74,781 cr",
    title: "Fake firms and fake GST bills",
    number: "₹74,781 crore of fake input tax credit found in 30,162 cases in 2025-26.",
    source: "Rajya Sabha reply, July 2026",
    url: "https://the420.in/gst-fake-itc-fraud-detection-fy26-rajya-sabha/",
  },
  {
    big: "100% advance",
    title: "Advance taken, goods never sent",
    number: "Even B2B marketplaces warn buyers about paying the full amount in advance.",
    source: "IndiaMART, January 2026",
    url: "https://corporate.indiamart.com/2026/01/07/dont-get-scammed-red-flags-for-online-buyers-on-b2b-platforms/",
  },
  {
    big: "Only 7%",
    title: "Small sellers are left out of new tools",
    number: "Only 7% of small businesses surveyed were exploring AI.",
    source: "PayNearby survey, BusinessWorld",
    url: "https://www.businessworld.in/article/only-7-msmes-using-ai-despite-broad-smartphone-upi-adoption-561271",
  },
];

const field = "mt-1 w-full border-2 border-ink bg-paper px-3 py-2 text-sm text-ink";
const action = "border-2 border-ink bg-ink px-4 py-2.5 text-sm font-semibold text-paper disabled:opacity-40";

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** One problem, where the fact comes from, and the tool that does something about it. */
function Tool({ big, title, fact, source, url, children }: { big: string; title: string; fact: string; source: string; url: string; children: ReactNode }) {
  return (
    <li className="flex flex-col border-2 border-ink bg-paper-raised shadow-[5px_5px_0_0_var(--ink)]">
      <div className="border-b-2 border-ink bg-[#e3f4ec] px-4 py-3">
        <p className="font-display text-2xl font-semibold tracking-[-0.03em] text-ink">{title}</p>
        <p className="mt-1 text-sm text-ink">
          <strong>{big}</strong> {fact}
        </p>
        <a href={url} target="_blank" rel="noreferrer" className="text-[0.7rem] text-ink-soft underline">{source}</a>
      </div>
      <div className="flex-1 space-y-3 p-4">{children}</div>
    </li>
  );
}

function GetPaid() {
  const [f, setF] = useState({ seller: "", buyer: "", amount: 500000, daysLate: 90 });
  const interest = lateInterest(f.amount, f.daysLate);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-ink-soft">Your business<input className={field} value={f.seller} maxLength={60} onChange={(e) => setF({ ...f, seller: e.target.value })} /></label>
        <label className="text-xs text-ink-soft">Who owes you<input className={field} value={f.buyer} maxLength={60} onChange={(e) => setF({ ...f, buyer: e.target.value })} /></label>
        <label className="text-xs text-ink-soft">Bill amount (₹)<input type="number" min={0} className={field} value={f.amount} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} /></label>
        <label className="text-xs text-ink-soft">Days late<input type="number" min={0} max={3650} className={field} value={f.daysLate} onChange={(e) => setF({ ...f, daysLate: Math.min(3650, Number(e.target.value)) })} /></label>
      </div>
      <p className="text-sm text-ink">They owe <strong className="text-verified">₹{money(f.amount + interest)}</strong>, including ₹{money(interest)} interest.</p>
      <button type="button" disabled={!(f.amount > 0 && f.daysLate > 0)} onClick={() => save("payment-reminder.txt", reminderLetter(f))} className={action}>⬇ Get my reminder letter</button>
      <p className="text-[0.7rem] text-ink-soft">An estimate under the MSMED Act, not legal advice.</p>
    </>
  );
}

function CheckSeller() {
  const [gstin, setGstin] = useState("");
  const c = checkGstin(gstin);
  return (
    <>
      <label className="text-xs text-ink-soft">Paste the seller&apos;s GSTIN<input className={`${field} font-mono uppercase`} value={gstin} maxLength={15} onChange={(e) => setGstin(e.target.value)} placeholder="15 characters" /></label>
      {gstin.length > 0 && (
        <p role="status" className={`border-2 p-3 text-sm ${c.valid ? "border-verified bg-[#e3f4ec] text-ink" : "border-blocked text-blocked"}`}>
          {c.valid ? `✓ A correctly formed number from ${c.state}. PAN inside it: ${c.pan}. Ask the seller to match this PAN.` : c.formatOk ? "✕ Wrong check character. This number is mistyped or made up. Do not pay." : "✕ Not a GSTIN. It should be 15 characters."}
        </p>
      )}
      <p className="text-[0.7rem] text-ink-soft">
        This checks the number itself. Confirm that it is registered on <a className="underline" href="https://services.gst.gov.in/services/searchtp" target="_blank" rel="noreferrer">the GST portal</a>.
      </p>
    </>
  );
}

function ScamCheck() {
  const [picked, setPicked] = useState<string[]>([]);
  const r = dealRisk(picked);
  const tone = r.level === "stop" ? "border-blocked text-blocked" : r.level === "careful" ? "border-review text-ink" : "border-verified text-ink";
  return (
    <>
      <fieldset className="space-y-1.5">
        <legend className="text-xs text-ink-soft">Before you pay anyone, tick what is true</legend>
        {WARNING_SIGNS.map((s) => (
          <label key={s.id} className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-1" checked={picked.includes(s.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))} />
            {s.text}
          </label>
        ))}
      </fieldset>
      <p role="status" className={`border-2 p-3 text-sm ${tone}`}>
        <strong className="uppercase">{r.level === "low" ? "Low risk" : r.level === "careful" ? "Be careful" : "Stop"}.</strong> {r.advice}
      </p>
    </>
  );
}

function Complain({ orders }: { orders: Order[] }) {
  const list = [...orders].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
  const [picked, setPicked] = useState("");
  const [error, setError] = useState("");
  const order = list.find((o) => o.id === picked) ?? list[0];
  if (!order) return <p className="text-sm text-ink-soft">Place an order first. Its complaint paper is then one click away.</p>;
  const make = async () => {
    setError("");
    const r = await api<{ events: EventRec[]; head: { hash: string | null } }>(`/api/market/orders/${order.id}`);
    if (!r.ok) return setError(r.error);
    const text = complaintDraft({ id: order.id, seller: order.vendorName.replace("[DEMO] ", ""), buyer: order.ownerOrg, task: order.task, amount: order.amount, status: order.status, createdAt: order.createdAt, headHash: r.data.head.hash ?? "none" });
    const steps = r.data.events.map((e, i) => `${i + 1}. ${e.type} by ${e.actor} at ${new Date(e.at).toISOString()}\n   previous ${e.prevHash}\n   hash ${e.hash}`);
    save(`complaint-${order.id}.txt`, `${text}\n\nRecord\n${steps.join("\n")}\n`);
  };
  return (
    <>
      <label className="text-xs text-ink-soft">Which order?
        <select className={field} value={order.id} onChange={(e) => setPicked(e.target.value)}>
          {list.map((o) => <option key={o.id} value={o.id}>{o.task} · ₹{money(o.amount)}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => void make()} className={action}>⬇ Get my complaint with proof</button>
      {error && <p role="alert" className="text-sm text-blocked">{error}</p>}
    </>
  );
}

/** Real problems, each with a tool that does something about it right here. */
export function Problems({ orders, onTab }: { orders: Order[]; onTab: (tab: "agents") => void }) {
  const fact = (p: (typeof PROBLEMS)[number]) => ({ big: p.big, fact: p.number, source: p.source, url: p.url });
  return (
    <section aria-label="Solve it now" className="space-y-4">
      <div data-guide="problems" className="border-2 border-ink bg-ink p-5 text-paper sm:p-7">
        <p className="font-mono text-[0.7rem] tracking-widest uppercase opacity-70">Built for India</p>
        <h2 className="mt-1 font-display text-3xl leading-tight font-semibold tracking-[-0.03em]">Stuck with one of these? Solve it here.</h2>
      </div>
      <ul className="grid gap-4 lg:grid-cols-2">
        <Tool title="Get my late payment" {...fact(PROBLEMS[0])}><GetPaid /></Tool>
        <Tool title="Check a seller before paying" {...fact(PROBLEMS[2])}><CheckSeller /></Tool>
        <Tool title="Is this deal a scam?" {...fact(PROBLEMS[3])}><ScamCheck /></Tool>
        <Tool title="Raise a dispute with proof" {...fact(PROBLEMS[1])}><Complain orders={orders} /></Tool>
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-ink bg-paper-raised p-4">
        <p className="text-sm text-ink">
          <strong>Not good with apps?</strong> Just speak, in Hindi or English. Your agent finds, bargains and orders for you.
        </p>
        <button type="button" onClick={() => { onTab("agents"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={action}>Talk to the Guardian →</button>
      </div>
    </section>
  );
}
