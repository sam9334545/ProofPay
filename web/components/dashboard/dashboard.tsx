"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AgentTree } from "@/components/dashboard/agent-tree";
import { ManualForm } from "@/components/dashboard/manual-form";
import { VoiceAgent } from "@/components/dashboard/voice-agent";
import { GuardianBot } from "@/components/guardian-bot";
import {
  CURRENCY,
  allocated,
  createAgent,
  isLive,
  loadAgents,
  money,
  revokeCascade,
  saveAgents,
  type Agent,
  type Draft,
} from "@/lib/agents";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

function Stat({ label, value, tone = "text-ink" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="border-2 border-ink bg-paper-raised px-4 py-3">
      <p className="font-mono text-[0.68rem] text-ink-soft uppercase">{label}</p>
      <p className={`mt-1 font-display text-2xl font-semibold tracking-[-0.03em] ${tone}`}>{value}</p>
      <p className="font-mono text-[0.68rem] text-ink-soft">{CURRENCY}</p>
    </div>
  );
}

export function Dashboard() {
  const router = useRouter();
  const [address, setAddress] = useState<string | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(0); // set after mount: the clock must not be read while prerendering
  const [form, setForm] = useState<{ open: boolean; parentId: string | null }>({ open: false, parentId: null });
  const agentsRef = useRef<Agent[]>([]);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((d: { address: string | null }) => {
        if (!d.address) return router.replace("/welcome");
        const saved = loadAgents(d.address);
        agentsRef.current = saved;
        setAgents(saved);
        setAddress(d.address);
        setNow(Date.now());
        setReady(true);
      })
      .catch(() => router.replace("/welcome"));
  }, [router]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const commit = (next: Agent[]) => {
    agentsRef.current = next;
    setAgents(next);
    if (address) saveAgents(address, next);
  };

  const create = (draft: Draft, via: Agent["via"]) => {
    const res = createAgent(agentsRef.current, draft, via);
    if ("error" in res) return { ok: false as const, error: res.error };
    commit(res.agents);
    return { ok: true as const, agent: res.agent };
  };

  const signOut = async () => {
    await fetch("/api/auth/session", { method: "DELETE" }).catch(() => {});
    router.push("/welcome");
  };

  if (!ready || !address) {
    return <p className="px-6 py-24 text-center font-mono text-sm text-ink-soft">Opening your dashboard…</p>;
  }

  const roots = agents.filter((a) => !a.parentId && isLive(a, now));
  const total = roots.reduce((s, a) => s + a.budget, 0);
  const given = roots.reduce((s, a) => s + allocated(agents, a.id), 0);

  return (
    <>
      <div aria-hidden="true" className="grid-bg pointer-events-none fixed inset-0 -z-10" />
      <header className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-6 py-5 sm:px-10">
        <div className="flex items-center gap-5">
          <Link href="/" className="flex items-center gap-2.5 font-display text-2xl leading-none font-semibold tracking-[-0.035em] text-ink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.svg" alt="" aria-hidden="true" className="h-7 w-auto" />
            ProofPay
          </Link>
          <Link href="/" className="text-sm text-ink-soft underline">
            ← Back to site
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[0.7rem] text-ink-soft">
          <span className="border border-line px-2.5 py-1">TESTNET · DemoUSD has no value</span>
          <span className="border border-line px-2.5 py-1 text-ink">{short(address)}</span>
          <button type="button" onClick={signOut} className="underline">
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1240px] gap-8 px-6 pb-20 sm:px-10 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-6 lg:self-start">
          <VoiceAgent agents={agents} onCreate={create} />
        </div>

        <section aria-label="Your agents" className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.04em] text-ink">Your agents</h1>
              <p className="mt-1 text-sm text-ink-soft">Each agent can only spend what you give it, on the job you set.</p>
            </div>
            <button
              type="button"
              onClick={() => setForm({ open: true, parentId: null })}
              className="border-2 border-ink bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-authority"
            >
              + New agent
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Stat label="Total budget" value={money(total)} />
            <Stat label="Given to helpers" value={money(given)} />
            <Stat label="Still free" value={money(total - given)} tone="text-verified" />
          </div>

          {form.open && (
            <ManualForm
              key={form.parentId ?? "root"}
              agents={agents}
              parentId={form.parentId}
              onCreate={(draft) => {
                const r = create(draft, "manual");
                return r.ok ? { ok: true } : r;
              }}
              onClose={() => setForm({ open: false, parentId: null })}
            />
          )}

          {agents.length === 0 ? (
            <div className="flex flex-col items-center gap-4 border-2 border-dashed border-line-strong px-6 py-12 text-center">
              <GuardianBot className="pointer-events-none aspect-[560/720] h-32" />
              <p className="font-display text-xl font-semibold tracking-[-0.03em] text-ink">No agents yet</p>
              <p className="max-w-sm text-sm text-ink-soft">
                Tap the mic and say what you need and how much it can spend. Or press “+ New agent” to fill it in yourself.
              </p>
            </div>
          ) : (
            <AgentTree
              agents={agents}
              now={now}
              onHelper={(id) => setForm({ open: true, parentId: id })}
              onRevoke={(id) => commit(revokeCascade(agentsRef.current, id))}
            />
          )}

          {agents.length > 0 && (
            <p className="text-xs text-ink-soft">
              These are drafts kept in this browser. Nothing is signed or paid yet.{" "}
              <button type="button" onClick={() => commit([])} className="underline">
                Reset demo data
              </button>
            </p>
          )}
        </section>
      </main>
    </>
  );
}
