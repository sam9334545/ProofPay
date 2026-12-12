"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CATEGORIES, type Category } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { Account } from "@/lib/market";

type Role = "owner" | "vendor";
const dash = (r: Role) => (r === "vendor" ? "/vendor" : "/dashboard");
const field =
  "mt-1.5 w-full border-2 border-ink bg-paper-raised px-3 py-2.5 text-base text-ink placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified";

/** One button that flips this wallet between its Owner side and its Vendor side. The first flip asks for the missing profile. */
export function RoleSwitch({ role }: { role: Role }) {
  const router = useRouter();
  const target: Role = role === "owner" ? "vendor" : "owner";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [setup, setSetup] = useState<{ org: string; contact: string } | null>(null);
  const [org, setOrg] = useState("");
  const [contact, setContact] = useState("");
  const [category, setCategory] = useState<Category>("DATA_PROCESSING");

  const switchTo = async (r: Role) => api<{ role: Role }>("/api/auth/switch", { body: { role: r } });

  const go = async () => {
    setBusy(true);
    setError("");
    const s = await switchTo(target);
    if (!s.ok) {
      setBusy(false);
      return setError(s.error);
    }
    const me = await api<{ account: Account | null; other: Account | null }>("/api/market/account");
    setBusy(false);
    if (me.ok && me.data.account) return router.push(dash(target));
    // No profile on this side yet: reuse what we already know about them.
    const prefill = { org: me.ok ? (me.data.other?.org ?? "") : "", contact: me.ok ? (me.data.other?.contact ?? "") : "" };
    setOrg(prefill.org);
    setContact(prefill.contact);
    setSetup(prefill);
  };

  const cancel = async () => {
    setSetup(null);
    setError("");
    await switchTo(role); // stay where we were
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api("/api/market/account", { body: { org, contact, category: target === "vendor" ? category : "" } });
    setBusy(false);
    if (r.ok) router.push(dash(target));
    else setError(r.error);
  };

  return (
    <>
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="border-2 border-ink bg-paper-raised px-3 py-1.5 font-sans text-xs font-medium text-ink transition-colors hover:bg-ink hover:text-paper disabled:opacity-50"
      >
        {busy && !setup ? "Switching…" : `Switch to ${target === "vendor" ? "Vendor" : "Owner"} ⇄`}
      </button>
      {error && !setup && (
        <span role="alert" className="text-xs text-blocked">
          {error}
        </span>
      )}

      {setup && (
        <div role="dialog" aria-modal="true" aria-label={`Set up your ${target} side`} className="fixed inset-0 z-[90] grid place-items-center bg-ink/40 px-4">
          <form onSubmit={save} className="sketch-card w-full max-w-md bg-paper-raised p-6 font-sans">
            <p className="font-mono text-[0.7rem] text-ink-soft uppercase">Same wallet, new side</p>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-[-0.03em] text-ink">
              {target === "vendor" ? "Start selling on ProofPay" : "Start buying with agents"}
            </h2>
            <p className="mt-2 text-sm text-ink-soft">
              {target === "vendor"
                ? "Your wallet stays the same. Add a few details and you can list services and receive requests."
                : "Your wallet stays the same. Add a few details and you can create agents and buy."}
            </p>
            <label className="mt-5 block text-sm font-medium text-ink">
              {target === "vendor" ? "Business name" : "Organisation name"}
              <input className={field} value={org} onChange={(e) => setOrg(e.target.value)} maxLength={60} required autoFocus />
            </label>
            <label className="mt-4 block text-sm font-medium text-ink">
              Your name
              <input className={field} value={contact} onChange={(e) => setContact(e.target.value)} maxLength={60} required />
            </label>
            {target === "vendor" && (
              <label className="mt-4 block text-sm font-medium text-ink">
                What do you mainly sell?
                <select className={field} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {error && (
              <p role="alert" className="mt-3 text-sm text-blocked">
                {error}
              </p>
            )}
            <div className="mt-6 flex items-center gap-4">
              <button type="submit" disabled={busy || !org.trim() || !contact.trim()} className="flex-1 border-2 border-ink bg-ink px-5 py-3 text-sm font-medium text-paper hover:bg-authority disabled:opacity-40">
                {busy ? "Saving…" : `Open my ${target} side`}
              </button>
              <button type="button" onClick={cancel} className="text-sm text-ink-soft underline">
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
