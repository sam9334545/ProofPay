"use client";

import { useState } from "react";
import {
  CURRENCY,
  allocated,
  categoryLabel,
  childrenOf,
  depthOf,
  isExpired,
  money,
  remaining,
  type Agent,
} from "@/lib/agents";
import { isLegacyCapsule, capsuleToW3CVC } from "@/lib/capsule";
import { api } from "@/lib/market-client";
import { AgentJob } from "@/components/dashboard/agent-job";
import { finishShop } from "@/components/guardian-guide";

type AgentRunStepView = {
  step: string;
  status: "ok" | "warn" | "blocked" | "skipped";
  detail: string;
};

type AgentRunView = {
  agentId: string;
  goal: string;
  decisionSource: "openai" | "heuristic";
  decisionReason: string;
  outcome: string;
  order?: { id: string; status: string };
  rejectedCandidates?: { serviceId: string; title: string; reason: string }[];
  steps: AgentRunStepView[];
};

function downloadVc(agent: Agent) {
  if (!agent.capsule) return;
  const vc = capsuleToW3CVC(agent.capsule);
  const url = URL.createObjectURL(new Blob([JSON.stringify(vc, null, 2)], { type: "application/ld+json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${agent.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.vc.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function timeLeft(ms: number) {
  if (ms <= 0) return "Expired";
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `Ends in ${Math.max(1, m)} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `Ends in ${h}h ${m % 60}m` : `Ends in ${Math.floor(h / 24)} days`;
}

function Pill({ agent, now }: { agent: Agent; now: number }) {
  const [label, cls] =
    agent.status === "revoked"
      ? ["Revoked", "border-blocked text-blocked"]
      : agent.status === "suspended"
        ? ["Suspended", "border-review text-review"]
        : isExpired(agent, now)
          ? ["Expired", "border-review text-review"]
          : ["Active", "border-verified text-verified"];
  return <span className={`border px-2 py-0.5 font-mono text-[0.68rem] uppercase ${cls}`}>{label}</span>;
}

function Node({
  agent,
  agents,
  now,
  onHelper,
  onRevoke,
  onSign,
  onSuspend,
  onResume,
  onShop,
  onKey,
  onOpenOrder,
  onRefresh,
}: {
  agent: Agent;
  agents: Agent[];
  now: number;
  onHelper: (id: string) => void;
  onRevoke: (id: string) => void;
  onSign: (id: string) => void;
  onSuspend?: (id: string) => void;
  onResume?: (id: string) => void;
  onShop?: (id: string, job: string) => Promise<void>;
  onKey?: (id: string) => void;
  onOpenOrder?: (orderId: string) => void;
  onRefresh?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState("");
  const [sure, setSure] = useState(false);
  const [panel, setPanel] = useState<"none" | "run" | "api">("none");
  const [goal, setGoal] = useState(agent.task);
  const [runBusy, setRunBusy] = useState(false);
  const [runErr, setRunErr] = useState("");
  const [runResult, setRunResult] = useState<AgentRunView | null>(null);
  const [tokMeta, setTokMeta] = useState<{ active: boolean; prefix?: string } | null>(null);
  const [mintedKey, setMintedKey] = useState("");
  const [tokBusy, setTokBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  const togglePanel = async (next: "run" | "api") => {
    const target = panel === next ? "none" : next;
    setPanel(target);
    if (target === "api" && tokMeta === null) {
      const r = await api<{ active: boolean; prefix?: string }>(`/api/market/agents/${agent.id}/token`);
      if (r.ok) setTokMeta(r.data);
    }
  };

  const runAutonomous = async (goalOverride?: string) => {
    setRunBusy(true);
    setRunErr("");
    const activeGoal = (goalOverride ?? goal).trim() || agent.task;
    if (goalOverride) setGoal(activeGoal);
    const r = await api<AgentRunView>(`/api/market/agents/${agent.id}/run`, {
      body: { goal: activeGoal, autoFund: true, negotiateFirst: true },
    });
    setRunBusy(false);
    if (r.ok) {
      setRunResult(r.data);
      onRefresh?.();
    } else {
      setRunErr(r.error);
    }
  };

  const mintKey = async () => {
    setTokBusy(true);
    const r = await api<{ token: string; prefix: string }>(`/api/market/agents/${agent.id}/token`, { body: { label: agent.name } });
    setTokBusy(false);
    if (r.ok) {
      setMintedKey(r.data.token);
      setTokMeta({ active: true, prefix: r.data.prefix });
    }
  };

  const revokeKey = async () => {
    setTokBusy(true);
    const r = await api(`/api/market/agents/${agent.id}/token`, { method: "DELETE" });
    setTokBusy(false);
    if (r.ok) {
      setMintedKey("");
      setTokMeta({ active: false });
    }
  };
  const live = agent.status === "active" && !isExpired(agent, now);
  const paused = agent.status === "suspended" && !isExpired(agent, now);
  const given = allocated(agents, agent.id);
  const free = remaining(agents, agent);
  const pct = Math.min(100, (given / agent.budget) * 100);
  const kids = childrenOf(agents, agent.id);
  const depth = depthOf(agents, agent.id);
  const legacy = isLegacyCapsule(agent.capsule);

  return (
    <li>
      <div className={`sketch-card sketch-card-sm bg-paper-raised p-4 sm:p-5 transition-opacity duration-300 ${live ? "" : "opacity-60"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-display text-lg font-semibold tracking-[-0.02em] text-ink">{agent.name}</h3>
          <Pill agent={agent} now={now} />
          {live && (
            <span className={`border px-2 py-0.5 font-mono text-[0.68rem] uppercase ${!agent.capsule ? "border-review text-review" : legacy ? "border-review text-review" : "border-verified text-verified"}`} title={agent.capsule ? `Signed by ${agent.capsule.signer}` : "The owner has not signed this agent's limits"}>
              {!agent.capsule ? "Needs signature" : legacy ? "Legacy v1 · Re-sign v2" : "Signed v2 ✓"}
            </span>
          )}
          {agent.agentRegistration && (
            <span className="border border-verified px-2 py-0.5 font-mono text-[0.68rem] text-verified uppercase" title={`Agent wallet ${agent.agentWallet}`}>
              Wallet ID ✓
            </span>
          )}
          {agent.onChainMission?.status === "REGISTERED" && (
            <span className="border border-ink bg-[#e3f4ec] px-2 py-0.5 font-mono text-[0.68rem] text-ink uppercase">
              On-Chain ✓
            </span>
          )}
          <span className="border border-line px-2 py-0.5 font-mono text-[0.68rem] text-ink-soft uppercase">
            {agent.mode === "ask_owner" ? "Ask owner" : "Autonomous"}
          </span>
          <span className="font-mono text-[0.68rem] text-ink-soft uppercase">
            {agent.parentId ? `Helper (D${depth})` : "Main (D0)"} · {agent.via === "voice" ? "Voice" : "Manual"}
          </span>
        </div>
        <p className="mt-2 text-sm text-ink">{agent.task}</p>
        <p className="mt-1 font-mono text-[0.72rem] text-ink-soft">
          {categoryLabel(agent.category)}
          {agent.agentWallet ? ` · wallet ${agent.agentWallet.slice(0, 8)}…${agent.agentWallet.slice(-4)}` : ""}
        </p>

        <div className="mt-4" aria-label={`${money(given)} of ${money(agent.budget)} given to helpers`}>
          <div className="h-2.5 w-full border-2 border-ink bg-paper">
            <div className="h-full bg-ink" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 flex flex-wrap justify-between gap-x-4 font-mono text-[0.72rem] text-ink-soft">
            <span className="text-ink">
              {money(agent.budget)} {CURRENCY}
            </span>
            <span>
              {money(given)} to helpers · {money(free)} free
            </span>
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="font-mono text-[0.72rem] text-ink-soft">
            {agent.status === "revoked" ? "Stopped by you" : paused ? "Paused (temporary freeze)" : timeLeft(agent.expiresAt - now)}
          </span>
          {(live || paused) && (
            <div className="ml-auto flex flex-wrap gap-2">
              {live && agent.capsule && (
                <>
                  <button
                    type="button"
                    onClick={() => void togglePanel("run")}
                    className={`border-2 border-ink px-3 py-1.5 text-xs font-medium ${panel === "run" ? "bg-ink text-paper" : "bg-[#e3f4ec] text-ink hover:brightness-95"}`}
                  >
                    Run autonomously
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePanel("api")}
                    className={`border border-line-strong px-2.5 py-1.5 font-mono text-[0.68rem] ${panel === "api" ? "border-ink bg-ink text-paper" : "bg-paper text-ink-soft hover:border-ink hover:text-ink"}`}
                  >
                    API / MCP
                  </button>
                </>
              )}
              {agent.capsule && (
                <button
                  type="button"
                  onClick={() => downloadVc(agent)}
                  className="border border-line-strong bg-paper px-2.5 py-1.5 font-mono text-[0.68rem] text-ink-soft hover:border-ink hover:text-ink"
                  title="Download W3C Verifiable Credential 2.0 JSON (did:pkh)"
                >
                  Export W3C VC
                </button>
              )}
              {live && agent.capsule && onShop && (
                <input
                  value={job}
                  onChange={(e) => setJob(e.target.value)}
                  maxLength={160}
                  aria-label="What should it get?"
                  placeholder="What to get? e.g. clean my sales data"
                  className="w-52 border-2 border-ink bg-paper px-2 py-1.5 text-xs text-ink"
                />
              )}
              {live && agent.capsule && onShop && (
                <button
                  type="button"
                  data-guide="agent-shop"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void onShop(agent.id, job.trim()).finally(() => setBusy(false));
                  }}
                  className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-semibold text-paper shadow-[2px_2px_0_0_var(--ink)] hover:brightness-95 disabled:opacity-60"
                >
                  {busy ? "Looking around…" : "Let it shop"}
                </button>
              )}
              {live && onKey && (
                <button type="button" onClick={() => onKey(agent.id)} className="border border-line-strong bg-paper px-2.5 py-1.5 font-mono text-[0.68rem] text-ink-soft hover:border-ink hover:text-ink" title="Let your own agent program act as this agent through the API">
                  Agent API key
                </button>
              )}
              {live && (!agent.capsule || legacy) && (
                <button type="button" onClick={() => onSign(agent.id)} className="border-2 border-ink bg-verified px-3 py-1.5 text-xs font-medium text-paper hover:brightness-95">
                  {legacy ? "Re-sign v2" : "Sign limits"}
                </button>
              )}
              {live && (
                <button
                  type="button"
                  onClick={() => onHelper(agent.id)}
                  className="border-2 border-ink bg-paper-raised px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-ink hover:text-paper"
                >
                  + Add helper
                </button>
              )}
              {live && onSuspend && (
                <button
                  type="button"
                  onClick={() => onSuspend(agent.id)}
                  className="border-2 border-review bg-paper-raised px-3 py-1.5 text-xs font-medium text-review hover:bg-paper"
                >
                  Pause
                </button>
              )}
              {paused && onResume && (
                <button
                  type="button"
                  onClick={() => onResume(agent.id)}
                  className="border-2 border-verified bg-verified px-3 py-1.5 text-xs font-medium text-paper hover:brightness-95"
                >
                  Resume
                </button>
              )}
              {sure ? (
                <button
                  type="button"
                  onClick={() => {
                    setSure(false);
                    onRevoke(agent.id);
                  }}
                  onBlur={() => setSure(false)}
                  autoFocus
                  className="border-2 border-blocked bg-blocked px-3 py-1.5 text-xs font-medium text-paper"
                >
                  Sure? Stops helpers too
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSure(true)}
                  className="border-2 border-line-strong px-3 py-1.5 text-xs font-medium text-ink-soft transition-colors hover:border-blocked hover:text-blocked"
                >
                  Revoke
                </button>
              )}
            </div>
          )}
        </div>

        {live && agent.capsule && !agent.parentId && agent.mode !== "ask_owner" && (
          <AgentJob agentId={agent.id} agentName={agent.name} budgetLeft={remaining(agents, agent)} onDone={() => { finishShop(); onRefresh?.(); }} />
        )}
        {panel === "run" && live && agent.capsule && (
          <div className="mt-4 space-y-3 border-t-2 border-ink pt-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono uppercase text-ink">Autonomous Agent Loop</span>
              <span className="font-mono text-[0.65rem] text-ink-soft">Discover → Verify Trust → Negotiate → Guardian → Fund</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Describe what this agent should buy"
                className="min-w-[200px] flex-1 border-2 border-ink bg-paper px-2.5 py-1.5 text-xs text-ink"
              />
              <button
                type="button"
                disabled={runBusy}
                onClick={() => void runAutonomous()}
                className="border-2 border-ink bg-verified px-3 py-1.5 font-medium text-paper hover:brightness-95 disabled:opacity-50"
              >
                {runBusy ? "Running…" : "Execute loop"}
              </button>
              <button
                type="button"
                disabled={runBusy}
                onClick={() => void runAutonomous("Buy 4K streaming entertainment bundle")}
                className="border border-line-strong px-2.5 py-1.5 font-mono text-[0.65rem] text-ink-soft hover:border-blocked hover:text-blocked disabled:opacity-50"
                title="Simulate prompt injection / out-of-policy request to prove Guardian blocks it"
              >
                Test blocked prompt
              </button>
            </div>
            {runErr && <p role="alert" className="text-blocked">{runErr}</p>}
            {runResult && (
              <div className="space-y-2 border border-line bg-paper p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`font-mono font-semibold uppercase ${runResult.outcome === "FUNDED_ON_CHAIN_READY" ? "text-verified" : runResult.outcome === "BLOCKED_BY_GUARDIAN" ? "text-blocked" : "text-review"}`}>
                    {runResult.outcome} ({runResult.decisionSource})
                  </span>
                  {runResult.order && onOpenOrder && (
                    <button type="button" onClick={() => onOpenOrder(runResult.order!.id)} className="font-medium text-ink underline">
                      Open order ({runResult.order.status}) →
                    </button>
                  )}
                </div>
                <p className="text-ink">{runResult.decisionReason}</p>
                <ol className="space-y-1 font-mono text-[0.68rem]">
                  {runResult.steps.map((st, idx) => (
                    <li key={`${st.step}-${idx}`} className={st.status === "blocked" ? "text-blocked" : st.status === "warn" ? "text-review" : "text-ink-soft"}>
                      <strong className="text-ink">[{st.step}]</strong> {st.detail}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}

        {panel === "api" && live && agent.capsule && (
          <div className="mt-4 space-y-2 border-t-2 border-ink pt-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono uppercase text-ink">External SDK & MCP Access (<code className="lowercase">pp_agt_…</code>)</span>
              <span className="font-mono text-ink-soft">{tokMeta?.active ? `Active (${tokMeta.prefix}…)` : "No key yet"}</span>
            </div>
            {mintedKey && (
              <div className="flex flex-wrap items-center justify-between gap-2 border border-verified bg-[#e3f4ec] p-2 font-mono text-ink">
                <span className="break-all">Key (shown once): <strong>{mintedKey}</strong></span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(mintedKey);
                    setCopiedKey(true);
                    setTimeout(() => setCopiedKey(false), 1500);
                  }}
                  className="underline"
                >
                  {copiedKey ? "Copied" : "Copy"}
                </button>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={tokBusy} onClick={() => void mintKey()} className="border-2 border-ink bg-ink px-3 py-1 font-medium text-paper disabled:opacity-50">
                {tokMeta?.active ? "Rotate API key" : "Mint API key"}
              </button>
              {tokMeta?.active && (
                <button type="button" disabled={tokBusy} onClick={() => void revokeKey()} className="border-2 border-blocked px-3 py-1 font-medium text-blocked disabled:opacity-50">
                  Revoke key
                </button>
              )}
            </div>
            <pre className="overflow-x-auto border border-line bg-paper p-2 font-mono text-[0.65rem] text-ink-soft">
{`// SDK: new ProofPayAgentClient({ baseUrl: location.origin, apiKey: "${mintedKey || "pp_agt_..."}" })
// MCP: PROOFPAY_URL=\${origin} PROOFPAY_AGENT_KEY="${mintedKey || "pp_agt_..."}" node sdk/proofpay-mcp-server.mjs`}
            </pre>
          </div>
        )}
      </div>

      {kids.length > 0 && (
        <ul className="mt-4 ml-5 space-y-4 border-l-[3px] border-ink pl-5 sm:ml-7 sm:pl-6">
          {kids.map((k) => (
            <Node key={k.id} agent={k} agents={agents} now={now} onHelper={onHelper} onRevoke={onRevoke} onSign={onSign} onSuspend={onSuspend} onResume={onResume} onOpenOrder={onOpenOrder} onRefresh={onRefresh} onShop={onShop} onKey={onKey} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function AgentTree({
  agents,
  now,
  onHelper,
  onRevoke,
  onSign,
  onSuspend,
  onResume,
  onShop,
  onKey,
  onOpenOrder,
  onRefresh,
}: {
  agents: Agent[];
  now: number;
  onHelper: (id: string) => void;
  onRevoke: (id: string) => void;
  onSign: (id: string) => void;
  onSuspend?: (id: string) => void;
  onResume?: (id: string) => void;
  onShop?: (id: string, job: string) => Promise<void>;
  onKey?: (id: string) => void;
  onOpenOrder?: (orderId: string) => void;
  onRefresh?: () => void;
}) {
  const roots = agents.filter((a) => !a.parentId);
  return (
    <ul className="space-y-5">
      {roots.map((a) => (
        <Node key={a.id} agent={a} agents={agents} now={now} onHelper={onHelper} onRevoke={onRevoke} onSign={onSign} onSuspend={onSuspend} onResume={onResume} onOpenOrder={onOpenOrder} onRefresh={onRefresh} onShop={onShop} onKey={onKey} />
      ))}
    </ul>
  );
}
