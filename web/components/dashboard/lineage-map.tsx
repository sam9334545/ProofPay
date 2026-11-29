"use client";

import { useMemo, useState } from "react";
import { CURRENCY, categoryLabel, isLive, money, type Agent } from "@/lib/agents";
import { layoutLineage, type AgentNode, type LNode, type OrderLite } from "@/lib/lineage";

const TONE = { ok: "var(--ink-soft)", blocked: "var(--blocked)", revoked: "var(--line-strong)" } as const;
const FILL: Record<string, string> = { live: "var(--paper-raised)", revoked: "var(--paper)", expired: "var(--paper)", unsigned: "var(--paper-raised)", paid: "var(--paper-raised)", progress: "var(--paper-raised)", blocked: "var(--paper-raised)", closed: "var(--paper)" };
const STROKE: Record<string, string> = { live: "var(--ink)", revoked: "var(--line-strong)", expired: "var(--line-strong)", unsigned: "var(--review)", paid: "var(--verified)", progress: "var(--review)", blocked: "var(--blocked)", closed: "var(--line-strong)" };
const NOTE: Record<string, string> = { live: "Signed and active", revoked: "Revoked", expired: "Expired", unsigned: "Needs your signature", paid: "Paid", progress: "In progress", blocked: "Blocked by the Guardian", closed: "Closed" };

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** The delegation tree as a picture: who gave authority to whom, what each agent bought, and what got stopped. */
export function LineageMap({ agents, orders, now, onRevoke, onHelper, onSign }: { agents: Agent[]; orders: OrderLite[]; now: number; onRevoke: (id: string) => void; onHelper: (id: string) => void; onSign: (id: string) => void }) {
  const layout = useMemo(() => layoutLineage(agents, orders, now), [agents, orders, now]);
  const [picked, setPicked] = useState<string | null>(null);
  const byId = new Map<string, LNode>(layout.nodes.map((n) => [n.id, n]));
  const sel = picked ? byId.get(picked) : undefined;
  const pad = 14;

  return (
    <section aria-label="Lineage map" className="sketch-card sketch-card-sm bg-paper-raised p-4">
      <div className="overflow-x-auto">
        <svg role="img" aria-label="Map of agents, helpers and purchases" width={layout.width + pad * 2} height={layout.height + pad * 2} viewBox={`${-pad} ${-pad} ${layout.width + pad * 2} ${layout.height + pad * 2}`} className="mx-auto block max-w-none">
          {layout.edges.map((e) => {
            const a = byId.get(e.from)!;
            const b = byId.get(e.to)!;
            const x1 = a.x + a.w / 2;
            const y1 = a.y + a.h;
            const x2 = b.x + b.w / 2;
            const y2 = b.y;
            const my = (y1 + y2) / 2;
            return <path key={`${e.from}-${e.to}`} d={`M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`} fill="none" stroke={TONE[e.tone]} strokeWidth={e.tone === "blocked" ? 2.5 : 2} strokeDasharray={e.dashed ? "6 5" : undefined} className={e.tone === "revoked" ? "opacity-70" : undefined} />;
          })}
          {layout.nodes.map((n) => {
            const chosen = picked === n.id;
            return (
              <g key={n.id} transform={`translate(${n.x} ${n.y})`} role="button" tabIndex={0} aria-label={n.kind === "agent" ? `${n.agent.name}: ${NOTE[n.state]}` : `${n.order.serviceTitle}: ${NOTE[n.state]}`} aria-pressed={chosen} onClick={() => setPicked(chosen ? null : n.id)} onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && (ev.preventDefault(), setPicked(chosen ? null : n.id))} className="cursor-pointer outline-none focus-visible:[&>rect]:stroke-[4]">
                <rect width={n.w} height={n.h} fill={FILL[n.state]} stroke={STROKE[n.state]} strokeWidth={chosen ? 4 : n.state === "blocked" ? 3 : 2.5} strokeDasharray={n.state === "blocked" ? "7 4" : undefined} />
                {n.kind === "agent" ? <AgentFace n={n} /> : (
                  <>
                    <text x={10} y={20} fontSize={12} fontWeight={600} fill="var(--ink)">{clip(n.order.serviceTitle, 20)}</text>
                    <text x={10} y={37} fontSize={11} fill="var(--ink-soft)">{clip(n.order.vendorName, 16)} · {money(n.order.amount)}</text>
                    <text x={10} y={50} fontSize={9.5} fontFamily="var(--font-mono, monospace)" fill={STROKE[n.state]}>{n.state === "blocked" ? "✗ BLOCKED" : n.state === "paid" ? "✓ PAID" : n.state === "progress" ? "… IN PROGRESS" : "CLOSED"}</text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[0.68rem] text-ink-soft" aria-hidden="true">
        <span><span className="text-verified">■</span> paid</span>
        <span><span className="text-review">■</span> needs signing / in progress</span>
        <span><span className="text-blocked">▨</span> blocked (dashed)</span>
        <span>▢ grey = revoked or expired</span>
        {layout.hidden > 0 && <span>{layout.hidden} older orders not drawn</span>}
      </div>

      <div aria-live="polite" className="mt-3 border-t-2 border-line pt-3 text-sm">
        {!sel ? (
          <p className="text-ink-soft">Tap an agent or a purchase to see its details.</p>
        ) : sel.kind === "agent" ? (
          <AgentDetail n={sel} agents={agents} onRevoke={onRevoke} onHelper={onHelper} onSign={onSign} now={now} />
        ) : (
          <div>
            <p className="font-medium text-ink">{sel.order.serviceTitle} from {sel.order.vendorName}: {money(sel.order.amount)} {CURRENCY}</p>
            <p className={sel.state === "blocked" ? "text-blocked" : "text-ink-soft"}>{NOTE[sel.state]}.{sel.state === "blocked" && sel.order.verdict?.reasons?.length ? ` ${sel.order.verdict.reasons.join(" ")}` : ""}</p>
          </div>
        )}
      </div>
    </section>
  );
}

function AgentFace({ n }: { n: AgentNode }) {
  const a = n.agent;
  const total = Math.max(a.budget, 1);
  const bw = n.w - 20;
  const seg = (v: number) => Math.max(0, Math.min(bw, (v / total) * bw));
  return (
    <>
      <text x={10} y={20} fontSize={13} fontWeight={700} fill={n.state === "revoked" || n.state === "expired" ? "var(--ink-soft)" : "var(--ink)"}>{clip(a.name, 15)}{a.parentId ? " · helper" : ""}</text>
      <text x={10} y={36} fontSize={11} fill="var(--ink-soft)">{clip(categoryLabel(a.category), 18)} · {money(a.budget)}</text>
      <g transform={`translate(10 44)`}>
        <rect width={bw} height={7} fill="var(--line)" />
        <rect width={seg(n.spent)} height={7} fill="var(--verified)" />
        <rect x={seg(n.spent)} width={seg(n.given)} height={7} fill="var(--authority, #5b6cff)" />
      </g>
      <text x={10} y={67} fontSize={9.5} fontFamily="var(--font-mono, monospace)" fill={STROKE[n.state]}>{n.state === "live" ? "✓ SIGNED" : n.state === "unsigned" ? "● SIGN TO USE" : n.state === "revoked" ? "✗ REVOKED" : "EXPIRED"}</text>
    </>
  );
}

function AgentDetail({ n, agents, onRevoke, onHelper, onSign, now }: { n: AgentNode; agents: Agent[]; onRevoke: (id: string) => void; onHelper: (id: string) => void; onSign: (id: string) => void; now: number }) {
  const a = n.agent;
  const live = isLive(a, now);
  const helpers = agents.filter((x) => x.parentId === a.id && x.status === "active").length;
  return (
    <div>
      <p className="font-medium text-ink">{a.name}: {NOTE[n.state]}</p>
      <p className="text-ink-soft">
        {money(n.spent)} spent or in escrow · {money(n.given)} given to helpers · {money(n.free)} free of {money(a.budget)} {CURRENCY}
      </p>
      {a.policy && (
        <p className="mt-1 text-ink-soft">
          Rules: {[a.policy.perTxCap !== undefined && `max ${money(a.policy.perTxCap)} per purchase`, a.policy.reviewAbove !== undefined && `asks you above ${money(a.policy.reviewAbove)}`, a.policy.vendors?.length && `${a.policy.vendors.length} approved vendor(s)`].filter(Boolean).join(" · ")}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-3">
        {n.state === "unsigned" && <button type="button" onClick={() => onSign(a.id)} className="border-2 border-ink bg-ink px-3 py-1.5 text-sm font-medium text-paper hover:bg-authority">Sign now</button>}
        {live && <button type="button" onClick={() => onHelper(a.id)} className="border-2 border-ink bg-paper-raised px-3 py-1.5 text-sm font-medium text-ink hover:bg-ink hover:text-paper">Add a helper</button>}
        {a.status === "active" && (
          <button type="button" onClick={() => onRevoke(a.id)} className="border-2 border-blocked px-3 py-1.5 text-sm font-medium text-blocked hover:bg-blocked hover:text-paper">
            Revoke{helpers ? ` (and ${helpers} helper${helpers > 1 ? "s" : ""})` : ""}
          </button>
        )}
      </div>
    </div>
  );
}
