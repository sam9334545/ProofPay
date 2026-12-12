"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityFeed } from "@/components/activity-feed";
import { Requests } from "@/components/dashboard/requests";
import { GuardianDesk, useProcure } from "@/components/dashboard/guardian-desk";
import { Negotiations } from "@/components/dashboard/live-bargain";
import { BuyerHome } from "@/components/dashboard/buyer-home";
import { HowItWorks } from "@/components/dashboard/how-it-works";
import { AgentTree } from "@/components/dashboard/agent-tree";
import { DatasetsPanel } from "@/components/dashboard/datasets-panel";
import { FeatureShowcase } from "@/components/dashboard/feature-showcase";
import { GuidedDemo } from "@/components/dashboard/guided-demo";
import { GuardianGuide, finishShop, useExplored, useShopDone, useVoiceDone } from "@/components/guardian-guide";
import { dashboardScene, demoProgress, exploreScene, journeyScene } from "@/lib/guide";
import { ImmunePanel } from "@/components/dashboard/immune-panel";
import { ManualForm } from "@/components/dashboard/manual-form";
import { SignCapsule } from "@/components/dashboard/sign-capsule";
import { Marketplace } from "@/components/dashboard/marketplace";
import { LineageMap } from "@/components/dashboard/lineage-map";
import { ChainProof } from "@/components/dashboard/chain-proof";
import { Highlights } from "@/components/dashboard/highlights";
import { Problems } from "@/components/dashboard/problems";
import { Finale } from "@/components/dashboard/finale";
import { OrderNotice } from "@/components/order-notice";
import { OrdersPanel } from "@/components/dashboard/orders-panel";
import { SpendReview } from "@/components/dashboard/spend-review";
import { TimeMachinePanel } from "@/components/dashboard/time-machine";
import { ReputationPanel } from "@/components/dashboard/reputation-panel";
import { AgentDecision, type ShopResult } from "@/components/dashboard/agent-decision";
import { AgentKeyDialog } from "@/components/dashboard/agent-key-dialog";
import { VoiceAgent } from "@/components/dashboard/voice-agent";
import { GuardianBot } from "@/components/guardian-bot";
import { ProfileMenu } from "@/components/profile-menu";
import { RoleSwitch } from "@/components/role-switch";
import { CURRENCY, allocated, clearSavedAgents, isLive, loadAgents, money, remaining, type Agent, type Draft } from "@/lib/agents";
import { api } from "@/lib/market-client";
import { useT, LangToggle } from "@/lib/i18n";
import { isFinal, STATUS_LABEL, type Account, type Order, type Service } from "@/lib/market";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const MAIN_TABS = ["agents", "ask", "processing", "orders", "market", "proof"];
type Tab = "agents" | "market" | "orders" | "review" | "activity" | "reputation" | "timemachine" | "immune" | "datasets" | "ask" | "processing" | "how" | "proof";
type KillState = { paused: boolean; at: number | null; reason: string | null; activeAgentsCount: number; revokedAgentsCount: number };
type ContractInfo = { network: string; deployed: boolean; rpcReachable: boolean; addresses: Record<string, string | null> };

function Stat({ label, value, tone = "text-ink" }: { label: string; value: string; tone?: string }) {
  const t = useT();
  return (
    <div className="border-2 border-ink bg-paper-raised px-4 py-3">
      <p className="font-mono text-[0.68rem] text-ink-soft uppercase">{t(label)}</p>
      <p className={`mt-1 font-display text-2xl font-semibold tracking-[-0.03em] ${tone}`}>{value}</p>
      <p className="font-mono text-[0.68rem] text-ink-soft">₹ {CURRENCY}</p>
    </div>
  );
}

export function Dashboard() {
  const t = useT();
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [tab, setTab] = useState<Tab>("agents");
  const [view, setView] = useState<"list" | "map">("list");
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [now, setNow] = useState(0); // set after mount: the clock must not be read while prerendering
  const [toast, setToast] = useState("");
  const [notice, setNotice] = useState("");
  const [shopped, setShopped] = useState<ShopResult | null>(null);
  const [keyInfo, setKeyInfo] = useState<{ agent: Agent; key: string } | null>(null);
  const [tick, setTick] = useState(0);
  const [signing, setSigning] = useState<Agent | null>(null);
  const [form, setForm] = useState<{ open: boolean; parentId: string | null }>({ open: false, parentId: null });
  const [killState, setKillState] = useState<KillState | null>(null);
  const [killModal, setKillModal] = useState(false);
  const [killReason, setKillReason] = useState("");
  const [demoOpen, setDemoOpen] = useState(false);
  // Counts finished requests, so "Processing" reloads and opens the newest one step by step.
  const [asked, setAsked] = useState(0);
  // The end of the Guardian's tour: the proof was seen, then the closing card.
  const [seenProof, setSeenProof] = useState(false);
  const [finale, setFinale] = useState<"no" | "open" | "done">("no");
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  // The home tab shows only the Guardian; totals, agents and activity open on request.
  const [details, setDetails] = useState(false);
  const [showcaseOpen, setShowcaseOpen] = useState(false);
  const [contracts, setContracts] = useState<ContractInfo | null>(null);
  const statuses = useRef<Map<string, string> | null>(null);
  const [demoEnabled, setDemoEnabled] = useState<boolean | null>(null);
  const voiceDone = useVoiceDone();
  const shopDone = useShopDone();
  const [explored, finishExplore] = useExplored("dashboard");

  useEffect(() => {
    if (!account) return;
    void api<{ enabled: boolean }>("/api/market/demo/scenario").then((r) => setDemoEnabled(r.ok && r.data.enabled));
  }, [account]);

  const refresh = useCallback(async () => {
    const [a, o, s, k, c] = await Promise.all([
      api<{ agents: Agent[] }>("/api/market/agents"),
      api<{ orders: Order[] }>("/api/market/orders"),
      api<{ services: Service[] }>("/api/market/services"),
      api<KillState>("/api/market/kill-switch"),
      api<ContractInfo>("/api/market/contracts"),
    ]);
    setNow(Date.now());
    setTick((t) => t + 1);
    if (a.ok) setAgents(a.data.agents);
    if (s.ok) setServices(s.data.services);
    if (k.ok) setKillState(k.data);
    if (c.ok) setContracts(c.data);
    if (o.ok) {
      setOrders(o.data.orders);
      setOrdersLoaded(true);
      const prev = statuses.current;
      if (prev) {
        const changed = o.data.orders.find((x) => prev.has(x.id) && prev.get(x.id) !== x.status && ["ACCEPTED", "SUBMITTED", "DECLINED", "EXPIRED"].includes(x.status));
        if (changed) setToast(`${changed.vendorName}: ${STATUS_LABEL[changed.status]} · ${changed.serviceTitle}`);
      }
      statuses.current = new Map(o.data.orders.map((x) => [x.id, x.status]));
    }
  }, []);

  const procure = useProcure(address, () => void refresh(), () => setTab("orders"));

  useEffect(() => {
    let live = true;
    void (async () => {
      const me = await api<{ account: Account | null; role: string; address: string }>("/api/market/account");
      if (!live) return;
      if (!me.ok) return router.replace("/welcome?mode=login");
      if (me.data.role === "vendor") return router.replace("/vendor");
      if (!me.data.account) return router.replace("/welcome?mode=login");
      setAccount(me.data.account);
      setAddress(me.data.address);
      // Agents saved in this browser before the server kept them move over once.
      const first = await api<{ agents: Agent[] }>("/api/market/agents");
      if (first.ok && first.data.agents.length === 0) {
        const saved = loadAgents(me.data.address);
        if (saved.length) {
          await api("/api/market/agents", { method: "PUT", body: { agents: saved } });
          clearSavedAgents(me.data.address);
        }
      }
      await refresh();
    })();
    return () => {
      live = false;
    };
  }, [router, refresh]);

  // Live updates: vendors answer in the background, so check again every 5 seconds.
  useEffect(() => {
    if (!account) return;
    const t = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(t);
  }, [account, refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const create = async (draft: Draft, via: Agent["via"]) => {
    const r = await api<Agent>("/api/market/agents", { body: { draft, via } });
    if (!r.ok) return { ok: false as const, error: r.error };
    setAgents((list) => [...list, r.data]);
    setSigning(r.data); // a new agent cannot spend until its owner signs its limits
    return { ok: true as const, agent: r.data };
  };

  const revoke = async (id: string) => {
    const r = await api<{ agents: Agent[] }>("/api/market/agents", { method: "PATCH", body: { id } });
    if (r.ok) setAgents(r.data.agents);
    else setNotice(r.error);
  };

  const shop = async (id: string, job: string) => {
    setShopped(null);
    const r = await api<{ order: Order | null; decision?: ShopResult["decision"]; message?: string }>(`/api/market/agents/${id}/shop`, { method: "POST", body: { job } });
    if (!r.ok) {
      setNotice(r.error);
      return;
    }
    setNotice("");
    setShopped({ agent: agents.find((a) => a.id === id)?.name ?? "Your agent", order: r.data.order, decision: r.data.decision, message: r.data.message });
    finishShop();
    if (r.data.order) upsertOrder(r.data.order);
    void refresh();
  };

  const mintKey = async (id: string) => {
    const r = await api<{ key: string }>(`/api/market/agents/${id}/key`, { method: "POST", body: {} });
    const agent = agents.find((a) => a.id === id);
    if (r.ok && agent) setKeyInfo({ agent, key: r.data.key });
    else if (!r.ok) setNotice(r.error);
  };

  const suspend = async (id: string) => {
    const r = await api<{ agents: Agent[] }>("/api/market/agents", { method: "PATCH", body: { id, action: "suspend", reason: "Owner temporary pause" } });
    if (r.ok) {
      setAgents(r.data.agents);
      setToast("Agent paused temporarily. Resume anytime.");
    } else setNotice(r.error);
  };

  const resumeAgent = async (id: string) => {
    const r = await api<{ agents: Agent[] }>("/api/market/agents", { method: "PATCH", body: { id, action: "resume" } });
    if (r.ok) {
      setAgents(r.data.agents);
      setToast("Agent resumed.");
    } else setNotice(r.error);
  };

  const reset = async () => {
    const r = await api<{ agents: Agent[] }>("/api/market/agents", { method: "DELETE" });
    if (r.ok) setAgents([]);
    else setNotice(r.error);
  };

  const triggerKillSwitch = async () => {
    const r = await api<KillState & { agents: Agent[] }>("/api/market/kill-switch", {
      body: { action: "activate", confirm: true, reason: killReason },
    });
    if (r.ok) {
      setKillState(r.data);
      setAgents(r.data.agents);
      setKillModal(false);
      setKillReason("");
      setToast("Emergency Kill Switch activated. All active agents have been revoked.");
      void refresh();
    } else setNotice(r.error);
  };

  const resumeKillSwitch = async () => {
    const r = await api<KillState & { agents: Agent[] }>("/api/market/kill-switch", { body: { action: "resume" } });
    if (r.ok) {
      setKillState(r.data);
      setToast("Account resumed. Create & sign new agents to resume spending.");
      void refresh();
    } else setNotice(r.error);
  };

  const upsertOrder = (o: Order) => {
    setOrders((list) => (list.some((x) => x.id === o.id) ? list.map((x) => (x.id === o.id ? o : x)) : [o, ...list]));
    void refresh();
  };

  if (!account || !address) {
    return <p className="px-6 py-24 text-center font-mono text-sm text-ink-soft">Opening your dashboard…</p>;
  }

  const roots = agents.filter((a) => !a.parentId && isLive(a, now));
  const total = roots.reduce((s, a) => s + a.budget, 0);
  const given = roots.reduce((s, a) => s + allocated(agents, a.id), 0);
  const spent = agents.filter((a) => a.status === "active").reduce((s, a) => s + (a.spent ?? 0), 0);
  const free = roots.reduce((s, a) => s + remaining(agents, a), 0);
  const openCount = orders.filter((o) => !isFinal(o.status)).length;
  const unsigned = agents.filter((a) => a.status === "active" && !a.capsule);
  if (tab === "proof" && !seenProof) setSeenProof(true);
  const waitingOnYou = orders.filter((o) => o.status === "SUBMITTED" || o.status === "PROPOSED").length;

  const TABS: { id: Tab; label: string; n: number }[] = [
    { id: "agents", label: "My agents", n: agents.length },
    { id: "ask", label: "New work", n: 0 },
    { id: "processing", label: "Processing", n: 0 },
    { id: "market", label: "Marketplace", n: services.length },
    { id: "orders", label: "Orders", n: openCount },
    { id: "review", label: "Spend review", n: 0 },
    { id: "reputation", label: "Reputation", n: 0 },
    { id: "activity", label: "Activity", n: 0 },
    { id: "timemachine", label: "Time Machine", n: 0 },
    { id: "immune", label: "Immune", n: 0 },
    { id: "datasets", label: "Datasets", n: 0 },
    { id: "proof", label: "Proof record", n: 0 },
    { id: "how", label: "How it works", n: 0 },
  ];

  return (
    <>
      <div aria-hidden="true" className="grid-bg pointer-events-none fixed inset-0 -z-10" />
      <header className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-5">
          <Link href="/" className="flex items-center gap-2.5 font-display text-2xl leading-none font-semibold tracking-[-0.035em] text-ink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.svg" alt="" aria-hidden="true" className="h-7 w-auto" />
            ProofPay
          </Link>
          <Link href="/" className="text-sm text-ink-soft underline">
            ← {t("Back to site")}
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[0.7rem] text-ink-soft">
          <span className="border border-ink px-2.5 py-1 text-ink">{t("OWNER")}</span>
          <LangToggle />
          <RoleSwitch role="owner" />
          <span className="border border-line px-2.5 py-1">
            {contracts?.deployed && contracts.rpcReachable
              ? `CHAIN: ${contracts.network.toUpperCase()} · DemoINR`
              : t("TESTNET · DemoINR has no value")}
          </span>
          <span className="border border-line px-2.5 py-1 text-ink">{short(address)}</span>
          <ProfileMenu role="owner" />
        </div>
      </header>

      {killModal && (
        <div role="dialog" aria-modal="true" aria-label="Confirm Emergency Kill Switch" className="fixed inset-0 z-[95] grid place-items-center bg-ink/50 px-4">
          <div className="sketch-card w-full max-w-md bg-paper-raised p-6">
            <p className="font-mono text-[0.7rem] text-blocked uppercase">{t("Emergency Kill Switch")}</p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-ink">Revoke all active agents immediately?</h2>
            <p className="mt-2 text-sm text-ink-soft">
              This will immediately revoke every active agent and sub-agent, cancel waiting negotiations, and block all new purchases on your account. Funds already released cannot be reversed.
            </p>
            <label className="mt-4 block text-xs font-medium text-ink">
              Reason (recorded in audit state)
              <input className="mt-1 w-full border-2 border-ink bg-paper px-3 py-2 text-sm" value={killReason} onChange={(e) => setKillReason(e.target.value)} placeholder="Suspected scope drift or prompt injection" maxLength={160} />
            </label>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => void triggerKillSwitch()} className="flex-1 border-2 border-blocked bg-blocked px-4 py-2.5 text-sm font-medium text-paper">
                Confirm Kill Switch
              </button>
              <button type="button" onClick={() => setKillModal(false)} className="border-2 border-ink bg-paper px-4 py-2.5 text-sm font-medium text-ink">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {signing && (
        <SignCapsule
          key={signing.id}
          agent={signing}
          address={address}
          onClose={() => setSigning(null)}
          onSigned={(a) => {
            setAgents((list) => list.map((x) => (x.id === a.id ? a : x)));
            setSigning(null);
            setToast(`${a.name} is signed. It can spend inside its limits now.`);
          }}
        />
      )}

      {toast && (
        <div role="status" className="fixed top-4 left-1/2 z-50 -translate-x-1/2 border-[3px] border-ink bg-verified px-5 py-3 text-sm font-medium text-paper shadow-[5px_5px_0_0_var(--ink)]">
          {toast}{" "}
          <button type="button" onClick={() => { setTab("orders"); setToast(""); }} className="ml-2 underline">
            View
          </button>
        </div>
      )}

      {finale === "open" && <Finale onClose={() => setFinale("done")} />}
      <OrderNotice orders={orders} ready={ordersLoaded} side="buyer" onView={(id) => { setTab("orders"); setOpenOrder(id); }} />

      <nav aria-label="Main tabs" className="sticky top-0 z-40 mb-6 border-y-2 border-ink bg-paper-raised">
        <div role="tablist" aria-label="Workspace" className="mx-auto flex w-full max-w-[1640px] gap-2 overflow-x-auto px-6 py-3 sm:px-10">
          {MAIN_TABS.map((id) => TABS.find((x) => x.id === id)!).map((tb) => (
            <button key={tb.id} type="button" role="tab" data-guide={`tab-${tb.id}`} aria-selected={tab === tb.id} onClick={() => setTab(tb.id)} className={`shrink-0 border-2 border-ink px-6 py-3.5 font-display text-lg font-semibold whitespace-nowrap ${tab === tb.id ? "bg-ink text-paper shadow-[3px_3px_0_0_var(--verified)]" : "bg-paper text-ink hover:bg-ink hover:text-paper"}`}>
              {t(tb.label)} {["agents", "market", "orders"].includes(tb.id) && <span className="ml-1 font-mono text-sm opacity-70">{tb.n}</span>}
            </button>
          ))}
          <span aria-hidden="true" className="mx-1 w-0.5 shrink-0 self-stretch bg-line-strong" />
          {TABS.filter((tb) => !MAIN_TABS.includes(tb.id)).map((tb) => (
            <button key={tb.id} type="button" role="tab" data-guide={`tab-${tb.id}`} aria-selected={tab === tb.id} onClick={() => setTab(tb.id)} className={`shrink-0 self-center border-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${tab === tb.id ? "border-ink bg-ink text-paper" : "border-line-strong bg-paper text-ink hover:border-ink"}`}>
              {t(tb.label)}
            </button>
          ))}
        </div>
      </nav>

      <main className="mx-auto flex w-full max-w-[1640px] flex-col gap-8 px-6 pb-20 sm:px-10">
        <div className="pr-1" hidden={tab !== "agents"}>
          <VoiceAgent agents={agents} onCreate={create} onRequest={procure.say} />
        </div>

        <div hidden={tab !== "agents"}>
          <GuardianDesk procure={procure} />
        </div>

        {tab === "agents" && procure.phase === "idle" && <Highlights agents={agents} orders={orders} onKill={() => setKillModal(true)} onTab={setTab} onWhy={() => setFinale("open")} />}
        {tab === "agents" && procure.phase === "idle" && <Problems orders={orders} onTab={setTab} />}

        {tab === "agents" && (
          <button type="button" aria-expanded={details} onClick={() => setDetails((v) => !v)} className="self-center border-2 border-line-strong bg-paper-raised px-4 py-2 text-sm font-medium text-ink hover:border-ink">
            {details ? "Hide details ▴" : "Show my agents and totals ▾"}
          </button>
        )}

        <section aria-label="Your workspace" hidden={tab === "agents" && !details} className="min-w-0 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.04em] text-ink">{account.org}</h1>
              <p className="mt-1 text-sm text-ink-soft">Create agents, give each a budget, and let them buy from vendors. You approve every payment.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" data-guide="feature-showcase" onClick={() => setShowcaseOpen((v) => !v)} className={`border-2 border-ink px-3.5 py-2.5 text-sm font-medium ${showcaseOpen ? "bg-verified text-paper" : "bg-paper-raised text-ink hover:bg-paper"}`}>
                {showcaseOpen ? "Hide showcase" : "Feature showcase"}
              </button>
              <button type="button" data-guide="demo-toggle" onClick={() => setDemoOpen((v) => !v)} className="border-2 border-ink bg-paper-raised px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-paper">
                {demoOpen ? "Hide 4-min demo" : "4-min guided demo"}
              </button>
              {killState?.paused ? (
                <button type="button" onClick={() => void resumeKillSwitch()} className="border-2 border-verified bg-verified px-3.5 py-2.5 text-sm font-medium text-paper">
                  Resume account
                </button>
              ) : (
                <button type="button" onClick={() => setKillModal(true)} className="border-2 border-blocked bg-paper-raised px-3.5 py-2.5 text-sm font-medium text-blocked hover:bg-blocked hover:text-paper">
                  Kill switch
                </button>
              )}
              <button type="button" data-guide="new-agent" onClick={() => { setTab("agents"); setForm({ open: true, parentId: null }); }} className="border-2 border-ink bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-authority">
                + New agent
              </button>
            </div>
          </div>

          {killState?.paused && (
            <div role="alert" className="border-[3px] border-blocked bg-paper-raised p-4 text-sm text-blocked">
              <strong>EMERGENCY KILL SWITCH ACTIVE:</strong> All active agents were revoked and new purchases are blocked.
              {killState.reason ? ` Reason: ${killState.reason}` : ""}
            </div>
          )}

          {showcaseOpen && (
            <FeatureShowcase
              onJump={(targetTab, targetView, note) => {
                setTab(targetTab);
                if (targetView) setView(targetView);
                setShowcaseOpen(false);
                if (note) setToast(note);
              }}
              onClose={() => setShowcaseOpen(false)}
            />
          )}

          {demoOpen && (
            <GuidedDemo
              agents={agents}
              orders={orders}
              services={services}
              onSignAgent={(a) => setSigning(a)}
              onRevokeAgent={revoke}
              onRefresh={refresh}
              onOpenOrder={(id) => { setOpenOrder(id); setTab("orders"); }}
            />
          )}

          {tab === "agents" && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Total budget" value={money(total)} />
            <Stat label="Given to helpers" value={money(given)} />
            <Stat label="Spent on orders" value={money(spent)} />
            <Stat label="Still free" value={money(free)} tone="text-verified" />
          </div>}

          {unsigned.length > 0 && (
            <button type="button" onClick={() => { setTab("agents"); setSigning(unsigned[0]); }} className="w-full border-2 border-review bg-paper-raised px-4 py-3 text-left text-sm text-ink">
              <strong>{unsigned.length}</strong> agent{unsigned.length > 1 ? "s need" : " needs"} your signature before {unsigned.length > 1 ? "they" : "it"} can spend. Tap to sign.
            </button>
          )}
          {waitingOnYou > 0 && (
            <button type="button" onClick={() => setTab("orders")} className="w-full border-2 border-review bg-paper-raised px-4 py-3 text-left text-sm text-ink">
              <strong>{waitingOnYou}</strong> order{waitingOnYou > 1 ? "s are" : " is"} waiting for you. Tap to review.
            </button>
          )}
          {notice && <p role="alert" className="border-2 border-blocked px-3 py-2 text-sm text-blocked">{notice}</p>}

          {/* Kept mounted so a half-typed request is not lost when looking at another tab. */}
          <div hidden={tab !== "ask"}>
            <BuyerHome address={address} onRefresh={() => void refresh()} onDone={() => { setAsked((v) => v + 1); setTab("processing"); }} />
          </div>
          {tab === "processing" && (
            <>
              <Negotiations version={asked} />
              <Requests orders={orders} version={asked} />
            </>
          )}
          {tab === "proof" && <ChainProof orders={orders} />}
          {tab === "how" && <HowItWorks agents={agents} now={now} />}

          {tab === "agents" && (
            <div className="space-y-6">
              {(agents.length === 0 || orders.length === 0) && (
                <section aria-label="Getting started" className="sketch-card sketch-card-sm bg-paper-raised p-5">
                  <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-ink">{t("Get going in three steps")}</h2>
                  <ol className="mt-3 space-y-2 text-sm">
                    {[
                      { done: agents.length > 0, text: "Create an agent and give it a budget", go: () => setForm({ open: true, parentId: null }), label: "Create agent" },
                      { done: orders.length > 0, text: "Let it buy a service from a vendor", go: () => setTab("market"), label: "Open marketplace" },
                      { done: orders.some((o) => o.status === "RELEASED"), text: "Check the delivery and release the payment", go: () => setTab("orders"), label: "See orders" },
                    ].map((st, i) => (
                      <li key={st.text} className="flex flex-wrap items-center justify-between gap-3">
                        <span className="flex items-center gap-3 text-ink">
                          <span aria-hidden="true" className={`grid h-6 w-6 place-items-center border-2 border-ink font-mono text-xs ${st.done ? "bg-verified text-paper" : "bg-paper"}`}>
                            {st.done ? "✓" : i + 1}
                          </span>
                          <span className={st.done ? "text-ink-soft line-through" : ""}>{t(st.text)}</span>
                        </span>
                        {!st.done && (
                          <button type="button" onClick={st.go} className="border-2 border-ink bg-paper-raised px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink hover:text-paper">
                            {t(st.label)}
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {form.open && (
                <ManualForm
                  key={form.parentId ?? "root"}
                  agents={agents}
                  parentId={form.parentId}
                  onCreate={async (draft) => {
                    const r = await create(draft, "manual");
                    return r.ok ? { ok: true as const } : r;
                  }}
                  onClose={() => setForm({ open: false, parentId: null })}
                />
              )}
              {agents.length === 0 ? (
                <div className="flex flex-col items-center gap-4 border-2 border-dashed border-line-strong px-6 py-12 text-center">
                  <GuardianBot className="pointer-events-none aspect-[560/720] h-32" />
                  <p className="font-display text-xl font-semibold tracking-[-0.03em] text-ink">No agents yet</p>
                  <p className="max-w-sm text-sm text-ink-soft">Tap the mic and say what you need and how much it can spend. Or press “+ New agent” to fill it in yourself.</p>
                </div>
              ) : (
                <div role="group" aria-label="How to show your agents" className="flex w-fit border-2 border-ink text-sm">
                  {(["list", "map"] as const).map((v) => (
                    <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`px-4 py-1.5 font-medium ${view === v ? "bg-ink text-paper" : "bg-paper-raised text-ink"}`}>
                      {v === "list" ? "List" : "Map"}
                    </button>
                  ))}
                </div>
              )}
              {agents.length > 0 && view === "map" && (
                <LineageMap agents={agents} orders={orders} now={now} onRevoke={(id) => void revoke(id)} onHelper={(id) => setForm({ open: true, parentId: id })} onSign={(id) => setSigning(agents.find((a) => a.id === id) ?? null)} />
              )}
              {agents.length > 0 && view === "list" && (
                <AgentTree
                  agents={agents}
                  now={now}
                  onHelper={(id) => setForm({ open: true, parentId: id })}
                  onRevoke={(id) => void revoke(id)}
                  onSuspend={(id) => void suspend(id)}
                  onResume={(id) => void resumeAgent(id)}
                  onShop={shop}
                  onKey={(id) => void mintKey(id)}
                  onSign={(id) => setSigning(agents.find((a) => a.id === id) ?? null)}
                  onOpenOrder={(id) => { setOpenOrder(id); setTab("orders"); }}
                  onRefresh={() => void refresh()}
                />
              )}
              {shopped && <AgentDecision result={shopped} onClose={() => setShopped(null)} onOrders={() => setTab("orders")} />}
              {keyInfo && <AgentKeyDialog agent={keyInfo.agent} apiKey={keyInfo.key} onClose={() => setKeyInfo(null)} />}
              {orders.length > 0 && (
                <section aria-label="Recent activity" className="sketch-card sketch-card-sm bg-paper-raised p-5">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-ink">Recent activity</h2>
                    <button type="button" onClick={() => setTab("activity")} className="text-sm text-ink-soft underline">
                      See all
                    </button>
                  </div>
                  <ActivityFeed role="owner" now={now} limit={5} refreshKey={tick} onOpen={(id) => { setOpenOrder(id); setTab("orders"); }} />
                </section>
              )}
              {agents.length > 0 && (
                <p className="text-xs text-ink-soft">
                  Demo project: sellers, ratings and money shown here are for demonstration.{" "}
                  <button type="button" onClick={() => void reset()} className="underline">Reset my agents</button>
                </p>
              )}
            </div>
          )}

          {tab === "market" && (
            <Marketplace
              agents={agents}
              onOrder={upsertOrder}
              onSent={(o) => {
                upsertOrder(o);
                setTab("orders");
                setOpenOrder(o.id);
              }}
            />
          )}

          {tab === "activity" && (
            <section aria-label="Activity">
              <p className="mb-4 max-w-xl text-sm text-ink-soft">Every check, payment and delivery across your orders, newest first. Tap an item to open that order.</p>
              <ActivityFeed role="owner" now={now} refreshKey={tick} onOpen={(id) => { setOpenOrder(id); setTab("orders"); }} />
            </section>
          )}

          {tab === "review" && <SpendReview now={now} refreshKey={tick} />}

          {tab === "reputation" && <ReputationPanel refreshKey={tick} onOpenOrder={(id) => { setOpenOrder(id); setTab("orders"); }} />}

          {tab === "orders" && <OrdersPanel orders={orders} now={now} openId={openOrder} onOpen={setOpenOrder} onChange={upsertOrder} />}

          {tab === "timemachine" && <TimeMachinePanel agents={agents} services={services} />}

          {tab === "immune" && <ImmunePanel refreshKey={tick} onRevoke={revoke} onKillSwitch={() => setKillModal(true)} />}

          {tab === "datasets" && <DatasetsPanel agents={agents} orders={orders} services={services} />}
        </section>
      </main>
      {demoEnabled !== null && now > 0 && (
        <GuardianGuide
          scene={
            demoOpen
              ? dashboardScene(demoProgress(agents, orders, services), { demoEnabled, demoOpen, signing: !!signing, voiceDone, shopDone, explored }, agents, orders)
              : !explored
                ? exploreScene("dashboard")
                : journeyScene({ phase: procure.phase, talked: procure.talked, auto: procure.mode === "auto", tab, orders: orders.length, seenProof, done: finale === "done" })
          }
          onContinue={explored && !demoOpen ? () => setFinale("open") : finishExplore}
          onShowcase={() => {
            setShowcaseOpen(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          autoAsk
        />
      )}
    </>
  );
}
