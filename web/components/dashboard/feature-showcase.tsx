"use client";

export type ShowcaseTab =
  | "agents"
  | "market"
  | "orders"
  | "review"
  | "activity"
  | "reputation"
  | "timemachine"
  | "immune"
  | "datasets";

type Item = {
  id: string;
  badge: string;
  title: string;
  summary: string;
  howTo: string;
  tab: ShowcaseTab;
  view?: "list" | "map";
  action?: string;
};

const FEATURES: Item[] = [
  {
    id: "hands-off",
    badge: "AUTONOMOUS",
    title: "Hands-Off Job & Sub-Agent Delegation",
    summary: "Give one sentence with a spend (e.g. 'clean my data for 1000 rupees'); the agent hires helpers, splits budgets, asks only for what's needed (file / link / brief), picks a seller, and locks escrow.",
    howTo: "Look inside any signed agent card under 'Hands-off' and click Assign.",
    tab: "agents",
    view: "list",
    action: "Open Hands-off",
  },
  {
    id: "lineage",
    badge: "DEPTH-3 TREE",
    title: "Lineage Map, Pause/Resume & Kill Switch",
    summary: "Visualizes your owner-signed agents and depth-3 attenuated helpers, plus non-destructive Pause/Resume and emergency Kill Switch.",
    howTo: "Switch My agents from List to Map, or test Pause/Kill switch.",
    tab: "agents",
    view: "map",
    action: "Open Lineage Map",
  },
  {
    id: "api-mcp",
    badge: "SDK & MCP",
    title: "External Agent API Keys & W3C VC (did:pkh)",
    summary: "Mint scoped Bearer keys (pp_agt_...) for LangChain, CrewAI, or the 9-tool MCP server, and export EIP-712 W3C Verifiable Credentials.",
    howTo: "Click 'API / MCP' or 'Export W3C VC' on any signed agent.",
    tab: "agents",
    view: "list",
    action: "View Agents",
  },
  {
    id: "escrow-court",
    badge: "ESCROW + COURT",
    title: "Escrow, Buyer-Vendor Chat & Dispute Court",
    summary: "Tracks PROPOSED → RELEASED, 72h MSMED Payment Promise auto-release, private SHA-256-logged order chat, GST invoices, and fair split-payout Dispute Court.",
    howTo: "Expand any order to chat, test EVM revert on BLOCKED orders, or open Dispute Court.",
    tab: "orders",
    action: "Open Orders",
  },
  {
    id: "reputation",
    badge: "NO FAKE STARS",
    title: "Contextual Per-Skill Reputation",
    summary: "Computes value-weighted, category-scoped reliability strictly from persisted Black Box events and ReputationRegistry.sol.",
    howTo: "Inspect agent & vendor per-category settlement track records.",
    tab: "reputation",
    action: "Open Reputation",
  },
  {
    id: "datasets",
    badge: "FIELD-MINIMIZED",
    title: "Field-Minimized Dataset Sharing",
    summary: "Automatically strips disallowed CSV columns and JSON keys (like SSNs) before sharing with a seller, logs SHA-256, and revokes immediately.",
    howTo: "Authorize a sample CSV share and revoke access in one click.",
    tab: "datasets",
    action: "Open Datasets",
  },
  {
    id: "spend-blackbox",
    badge: "BLACK BOX",
    title: "Spend Review & Tamper-Evident Audit Chain",
    summary: "Audits DemoINR spend, negotiation savings, GST invoices, CSV/JSON exports, and global SHA-256 hash-chain verification.",
    howTo: "Review consolidated spend or inspect the Activity timeline.",
    tab: "review",
    action: "Open Spend review",
  },
  {
    id: "sim-tools",
    badge: "SIMULATED",
    title: "Time Machine & Digital Immune System",
    summary: "Replay past capsule limits at historical timestamps and inspect rule-based anomaly blast-radius alerts from blocked attempts.",
    howTo: "Pick a past timestamp or review flagged anomaly scores.",
    tab: "timemachine",
    action: "Open Time Machine",
  },
  {
    id: "marketplace",
    badge: "2-SIDED",
    title: "Marketplace Search & Vendor Mode",
    summary: "Synonym-aware service search with privacy-floored buyer demand insights. Use 'Switch to Vendor' in top bar on the same wallet.",
    howTo: "Search services or switch roles to publish listings & mint Seller keys (pp_vnd_...).",
    tab: "market",
    action: "Open Marketplace",
  },
];

export function FeatureShowcase({
  onJump,
  onClose,
}: {
  onJump: (tab: ShowcaseTab, view?: "list" | "map", note?: string) => void;
  onClose: () => void;
}) {
  return (
    <section aria-label="ProofPay Feature Showcase" className="sketch-card sketch-card-sm bg-paper-raised p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[0.68rem] tracking-widest text-verified uppercase">Complete Platform Tour</p>
          <h2 className="mt-1 font-display text-xl font-semibold tracking-[-0.03em] text-ink">
            Every ProofPay Feature &amp; How to Try It
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            Jump straight into any module below — from autonomous multi-agent delegation and MCP keys to Negotiation Court and Time Machine.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="border-2 border-ink bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink hover:text-paper"
        >
          Close showcase
        </button>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {FEATURES.map((f) => (
          <article key={f.id} className="flex flex-col justify-between border-2 border-ink bg-paper p-3.5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="border border-ink bg-paper-raised px-1.5 py-0.5 font-mono text-[0.62rem] uppercase text-verified">
                  {f.badge}
                </span>
              </div>
              <h3 className="mt-2 font-display text-base font-semibold tracking-[-0.02em] text-ink">{f.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-soft">{f.summary}</p>
              <p className="mt-2 border-l-2 border-verified pl-2 text-[0.72rem] text-ink">
                <strong>Try it:</strong> {f.howTo}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onJump(f.tab, f.view, `${f.title}: ${f.howTo}`)}
              className="mt-3 border-2 border-ink bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-authority"
            >
              {f.action ?? "Explore"} →
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
