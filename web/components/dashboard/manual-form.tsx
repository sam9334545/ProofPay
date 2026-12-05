"use client";

import { useState, type FormEvent } from "react";
import {
  CATEGORIES,
  CURRENCY,
  MAX_BUDGET,
  TTL_OPTIONS,
  find,
  isLive,
  money,
  remaining,
  type Agent,
  type Category,
  type Draft,
} from "@/lib/agents";

type Result = { ok: true } | { ok: false; error: string };

const field =
  "mt-1.5 w-full border-2 border-ink bg-paper-raised px-3 py-2.5 text-base text-ink placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified";

export function ManualForm({
  agents,
  parentId: initialParent,
  onCreate,
  onClose,
}: {
  agents: Agent[];
  parentId: string | null;
  onCreate: (draft: Draft) => Promise<Result>;
  onClose: () => void;
}) {
  const [parentId, setParentId] = useState<string | null>(initialParent);
  const [task, setTask] = useState("");
  const [category, setCategory] = useState<Category>("GENERAL");
  const [budget, setBudget] = useState("");
  const [ttlHours, setTtlHours] = useState(24);
  const [mode, setMode] = useState<"autonomous" | "ask_owner">("autonomous");
  const [capText, setCapText] = useState("");
  const [reviewText, setReviewText] = useState("");
  const [vendorText, setVendorText] = useState("");
  const [error, setError] = useState("");

  const parents = agents.filter((a) => isLive(a));
  const parent = find(agents, parentId);
  const left = parent ? remaining(agents, parent) : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await onCreate({
      task,
      category: parent ? parent.category : category,
      budget: Number(budget),
      parentId,
      ttlHours,
      mode,
      policy: {
        perTxCap: capText ? Number(capText) : undefined,
        reviewAbove: reviewText ? Number(reviewText) : undefined,
        vendors: vendorText.split(/[\s,]+/).filter(Boolean),
      },
    });
    if (res.ok) onClose();
    else setError(res.error);
  };

  return (
    <form onSubmit={submit} className="sketch-card bg-paper-raised p-5 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-ink">
          {parent ? `New helper for ${parent.name}` : "New agent"}
        </h2>
        <button type="button" onClick={onClose} className="text-sm text-ink-soft underline">
          Close
        </button>
      </div>

      <label className="mt-5 block text-sm font-medium text-ink">
        Who is it for?
        <select
          className={field}
          value={parentId ?? ""}
          onChange={(e) => {
            setParentId(e.target.value || null);
            setError("");
          }}
        >
          <option value="">A new main agent</option>
          {parents.map((a) => (
            <option key={a.id} value={a.id}>
              Helper for {a.name}
            </option>
          ))}
        </select>
      </label>

      <label className="mt-4 block text-sm font-medium text-ink">
        What is the job?
        <input
          className={field}
          value={task}
          onChange={(e) => setTask(e.target.value)}
          placeholder="Clean the customer spreadsheet"
          maxLength={120}
          required
        />
      </label>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          Category
          <select
            className={`${field} disabled:opacity-60`}
            value={parent ? parent.category : category}
            disabled={!!parent}
            onChange={(e) => setCategory(e.target.value as Category)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink">
          Budget ({CURRENCY})
          <input
            className={field}
            type="number"
            inputMode="decimal"
            min={1}
            max={MAX_BUDGET}
            step="any"
            value={budget}
            onChange={(e) => {
              setBudget(e.target.value);
              setError("");
            }}
            placeholder="5000"
            required
          />
        </label>
      </div>
      {parent && left !== null && (
        <p className="mt-2 font-mono text-[0.72rem] text-ink-soft">
          {parent.name} has {money(left)} {CURRENCY} left to give. A helper stays in the same category and ends no later than its parent.
        </p>
      )}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          How long does it last?
          <select className={field} value={ttlHours} onChange={(e) => setTtlHours(Number(e.target.value))}>
            {TTL_OPTIONS.map((t) => (
              <option key={t.hours} value={t.hours}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink">
          Approval mode
          <select className={field} value={mode} onChange={(e) => setMode(e.target.value as "autonomous" | "ask_owner")}>
            <option value="autonomous">Autonomous (within signed limits)</option>
            <option value="ask_owner">Ask owner before every purchase</option>
          </select>
        </label>
      </div>

      <details className="mt-4 border-2 border-line px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium text-ink">Spending rules (optional)</summary>
        <p className="mt-2 text-xs text-ink-soft">These are signed with the agent. Helpers can only make them stricter.</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-ink">
            Biggest single purchase ({CURRENCY})
            <input className={field} type="number" min={1} step="any" value={capText} onChange={(e) => setCapText(e.target.value)} placeholder="No limit" />
          </label>
          <label className="block text-sm font-medium text-ink">
            Ask me above ({CURRENCY})
            <input className={field} type="number" min={1} step="any" value={reviewText} onChange={(e) => setReviewText(e.target.value)} placeholder="Never ask" />
          </label>
        </div>
        <label className="mt-3 block text-sm font-medium text-ink">
          Only pay these vendor wallets
          <textarea className={`${field} font-mono text-xs`} rows={2} value={vendorText} onChange={(e) => setVendorText(e.target.value)} placeholder="0x… one per line. Leave empty for any vendor." />
        </label>
      </details>

      {error && (
        <p role="alert" className="mt-4 border-2 border-blocked px-3 py-2 text-sm text-blocked">
          {error}
        </p>
      )}

      <button
        type="submit"
        className="mt-6 w-full border-2 border-ink bg-ink px-5 py-3 text-sm font-medium text-paper transition-colors hover:bg-authority"
      >
        Create {parent ? "helper" : "agent"}
      </button>
    </form>
  );
}
