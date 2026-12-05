"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/market-client";
import type { Agent } from "@/lib/agents";
import type { Order, Service } from "@/lib/market";
import type { DatasetShare } from "@/lib/market-store";

const field =
  "mt-1 w-full border-2 border-ink bg-paper-raised px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-verified";

/**
 * Owner-controlled Dataset-Sharing Permission Workflow (Priority 14).
 * Tracks explicit sharing authorization, SHA-256 fingerprint, allowed fields, and instant revocation.
 */
export function DatasetsPanel({ agents, orders, services }: { agents: Agent[]; orders: Order[]; services: Service[] }) {
  const [shares, setShares] = useState<DatasetShare[]>([]);
  const [agentId, setAgentId] = useState(agents.find((a) => a.status === "active")?.id ?? "");
  const [vendor, setVendor] = useState(services[0]?.vendor ?? "");
  const [orderId, setOrderId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fieldsText, setFieldsText] = useState("customer_id, email_domain, region");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void api<{ datasets: DatasetShare[] }>("/api/market/datasets").then((r) => {
      if (live && r.ok) setShares(r.data.datasets);
    });
    return () => {
      live = false;
    };
  }, []);

  const vendors = Array.from(new Map(services.map((s) => [s.vendor, s.vendorName])).entries());

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const fieldsAllowed = fieldsText.split(/[\s,]+/).filter(Boolean);
    const r = await api<DatasetShare>("/api/market/datasets", {
      body: { agentId, vendor, ...(orderId ? { orderId } : {}), title, description, fieldsAllowed, content: content || title },
    });
    setBusy(false);
    if (r.ok) {
      setShares((list) => [r.data, ...list]);
      setTitle("");
      setDescription("");
      setContent("");
    } else setError(r.error);
  };

  const revoke = async (id: string) => {
    setBusy(true);
    const r = await api<DatasetShare>("/api/market/datasets", { method: "PATCH", body: { id, action: "revoke" } });
    setBusy(false);
    if (r.ok) setShares((list) => list.map((x) => (x.id === id ? r.data : x)));
    else setError(r.error);
  };

  return (
    <section aria-label="Dataset sharing permissions" className="space-y-5">
      <div className="sketch-card sketch-card-sm bg-paper-raised p-5">
        <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-ink">Authorize Dataset Sharing</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Explicitly grant a vendor scoped access to dataset metadata and allowed fields. Vendors only see active shares authorized for their wallet, and revocation takes effect immediately.
        </p>

        {agents.filter((a) => a.status === "active").length === 0 || vendors.length === 0 ? (
          <p className="mt-4 border-2 border-dashed border-line-strong p-4 text-sm text-ink-soft">
            Need at least one active agent and one marketplace vendor to authorize a dataset share.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-xs font-medium text-ink">
                Authorizing agent
                <select className={field} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                  {agents.filter((a) => a.status === "active").map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-ink">
                Target vendor
                <select className={field} value={vendor} onChange={(e) => setVendor(e.target.value)}>
                  {vendors.map(([addr, name]) => (
                    <option key={addr} value={addr}>{name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-ink">
                Link to order (optional)
                <select className={field} value={orderId} onChange={(e) => setOrderId(e.target.value)}>
                  <option value="">None</option>
                  {orders.filter((o) => o.vendor === vendor).map((o) => (
                    <option key={o.id} value={o.id}>{o.serviceTitle} ({o.status})</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-ink">
                Dataset title
                <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Q3 Customer Cohort (Anonymized)" required />
              </label>
              <label className="block text-xs font-medium text-ink">
                Permitted fields (comma-separated)
                <input className={field} value={fieldsText} onChange={(e) => setFieldsText(e.target.value)} required />
              </label>
            </div>
            <label className="block text-xs font-medium text-ink">
              Scope notes / description
              <input className={field} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Only non-PII columns for deduplication" />
            </label>
            <label className="block text-xs font-medium text-ink">
              Sample / payload to fingerprint (hashed with SHA-256; never sent to unauthorized parties)
              <textarea className={`${field} font-mono text-xs`} rows={2} value={content} onChange={(e) => setContent(e.target.value)} placeholder="id,region\n1,IN-KA" />
            </label>
            {error && <p role="alert" className="text-xs text-blocked">{error}</p>}
            <button type="submit" disabled={busy} className="border-2 border-ink bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-authority disabled:opacity-50">
              {busy ? "Authorizing…" : "Authorize & log dataset share"}
            </button>
          </form>
        )}
      </div>

      <ul className="space-y-3">
        {shares.map((s) => (
          <li key={s.id} className="sketch-card sketch-card-sm bg-paper-raised p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-display text-base font-semibold text-ink">{s.title}</p>
                <p className="text-xs text-ink-soft">Shared with {s.vendorName} · fields: {s.fieldsAllowed.join(", ")}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`border px-2 py-0.5 font-mono text-[0.65rem] uppercase ${s.status === "ACTIVE" ? "border-verified text-verified" : "border-blocked text-blocked"}`}>
                  {s.status}
                </span>
                {s.status === "ACTIVE" && (
                  <button type="button" disabled={busy} onClick={() => void revoke(s.id)} className="border-2 border-blocked px-2.5 py-1 text-xs font-medium text-blocked hover:bg-blocked hover:text-paper">
                    Revoke access
                  </button>
                )}
              </div>
            </div>
            <p className="mt-2 font-mono text-[0.68rem] text-ink-soft">SHA-256 #{s.sha256.slice(0, 16)}… · {s.sizeBytes} bytes</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
