"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/market-client";
import type { Account } from "@/lib/market";
import { BUSINESS_TYPES, type BusinessDetails } from "@/lib/verify-business";

const EMPTY: BusinessDetails = { legalName: "", type: "Proprietor", pan: "", gstin: "", udyam: "", address: "", city: "", pin: "", mobile: "" };
const field = "mt-1 w-full border-2 border-ink bg-paper px-2.5 py-2 text-sm text-ink";
const FIELDS: [keyof BusinessDetails, string, string][] = [
  ["legalName", "Business name on your papers", "Sharma Data Works"],
  ["pan", "PAN", "ABCDE1234F"],
  ["gstin", "GSTIN (if registered for GST)", "15 characters"],
  ["udyam", "Udyam number (if no GSTIN)", "UDYAM-RJ-17-0012345"],
  ["address", "Shop or office address", "Shop 4, MI Road"],
  ["city", "City", "Jaipur"],
  ["pin", "PIN code", "302001"],
  ["mobile", "Mobile number", "10 digits"],
];

/** The seller's badge: shows it, or asks for the details that earn it. */
export function VerifyBusiness({ onDone }: { onDone?: () => void } = {}) {
  const [state, setState] = useState<"loading" | "none" | "done">("loading");
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<BusinessDetails>(EMPTY);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api<{ account: Account | null }>("/api/market/account").then((r) => setState(r.ok && r.data.account?.verification ? "done" : "none"));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api("/api/market/account/verify", { body: d });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setState("done");
      onDone?.();
  };

  if (state === "loading") return null;
  if (state === "done")
    return (
      <p className="border-2 border-verified bg-[#e3f4ec] px-4 py-3 text-sm text-ink">
        <strong>✓ Verified seller.</strong> Buyers can find you in the market. Details were checked for correct format, not with a government office.
      </p>
    );
  return (
    <section data-guide="verify-business" aria-label="Get verified" className="border-2 border-review bg-paper-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">Get your Verified badge</h2>
          <p className="text-sm text-ink-soft">Verified sellers show a badge, and buyers trust them more.</p>
        </div>
        {!open && <button type="button" onClick={() => setOpen(true)} className="border-2 border-ink bg-ink px-4 py-2 text-sm font-medium text-paper">Add business details</button>}
      </div>
      {open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-ink">
            Kind of business
            <select className={field} value={d.type} onChange={(e) => setD({ ...d, type: e.target.value })}>
              {BUSINESS_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          {FIELDS.map(([k, label, hint]) => (
            <label key={k} className="text-sm font-medium text-ink">
              {label}
              <input className={field} value={d[k]} placeholder={hint} required={k !== "gstin" && k !== "udyam"} onChange={(e) => setD({ ...d, [k]: e.target.value })} />
            </label>
          ))}
          {error && <p role="alert" className="text-sm text-blocked sm:col-span-2">{error}</p>}
          <button type="submit" disabled={busy} className="border-2 border-ink bg-verified px-4 py-2.5 text-sm font-semibold text-paper disabled:opacity-50 sm:col-span-2">
            {busy ? "Checking…" : "Check and get verified"}
          </button>
        </form>
      )}
    </section>
  );
}
