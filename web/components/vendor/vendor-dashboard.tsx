"use client";

import { NegotiationInbox } from "@/components/vendor/negotiation-inbox";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GuardianBot } from "@/components/guardian-bot";
import { ActivityFeed } from "@/components/activity-feed";
import { ProfileMenu } from "@/components/profile-menu";
import { RoleSwitch } from "@/components/role-switch";
import { VerifyBusiness } from "@/components/vendor/verify-business";
import { InsightsPanel } from "@/components/vendor/insights-panel";
import { MarketPanel } from "@/components/vendor/market-panel";
import { OrderCard } from "@/components/vendor/order-card";
import { ServicesPanel } from "@/components/vendor/services-panel";
import { CATEGORIES, categoryLabel, type Category } from "@/lib/agents";
import { useT, LangToggle } from "@/lib/i18n";
import { api, amountText, timeLeft } from "@/lib/market-client";
import type { Account, Order, Service } from "@/lib/market";
import type { DatasetShare } from "@/lib/market-store";

type Stats = {
  locked: number;
  paid: number;
  received: number;
  acceptanceRate: number | null;
  avgResponseMs: number | null;
  completed: number;
  byCategory: Record<string, { paid: number; rejected: number }>;
};

const TABS = [
  { id: "requests", label: "New requests", match: ["PENDING"] },
  { id: "work", label: "In progress", match: ["ACCEPTED", "REJECTED"] },
  { id: "delivered", label: "Delivered", match: ["SUBMITTED"] },
  { id: "done", label: "Finished", match: ["RELEASED", "DECLINED", "CANCELLED", "EXPIRED", "REFUNDED"] },
  { id: "insights", label: "Insights", match: [] },
  { id: "market", label: "Market", match: [] },
  { id: "all", label: "All orders", match: [] },
  { id: "activity", label: "Activity", match: [] },
  { id: "services", label: "My services", match: [] },
] as const;
type TabId = (typeof TABS)[number]["id"];

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

function Stat({ label, value, sub, tone = "text-ink" }: { label: string; value: string; sub?: string; tone?: string }) {
  const t = useT();
  return (
    <div className="border-2 border-ink bg-paper-raised px-4 py-3">
      <p className="font-mono text-[0.68rem] text-ink-soft uppercase">{t(label)}</p>
      <p className={`mt-1 font-display text-2xl font-semibold tracking-[-0.03em] ${tone}`}>{value}</p>
      {sub && <p className="font-mono text-[0.68rem] text-ink-soft">{t(sub)}</p>}
    </div>
  );
}

export function VendorDashboard() {
  const t = useT();
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [address, setAddress] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [tab, setTab] = useState<TabId>("requests");
  const [open, setOpen] = useState<string | null>(null);
  const [now, setNow] = useState(0); // set after mount: the clock must not be read while prerendering
  const [toast, setToast] = useState("");
  const [tick, setTick] = useState(0);
  const [marketQuery, setMarketQuery] = useState("");
  const [datasets, setDatasets] = useState<DatasetShare[]>([]);
  const seen = useRef<Set<string> | null>(null);

  const refresh = useCallback(async () => {
    const [o, s, st, ds] = await Promise.all([
      api<{ orders: Order[] }>("/api/market/orders"),
      api<{ services: Service[] }>("/api/market/services?mine=1"),
      api<Stats>("/api/market/stats"),
      api<{ datasets: DatasetShare[] }>("/api/market/datasets"),
    ]);
    setNow(Date.now());
    setTick((t) => t + 1);
    if (o.ok) {
      setOrders(o.data.orders);
      const pending = o.data.orders.filter((x) => x.status === "PENDING");
      if (seen.current) {
        const fresh = pending.filter((x) => !seen.current!.has(x.id));
        if (fresh.length) setToast(`New request from ${fresh[0].ownerOrg}: ${fresh[0].serviceTitle}`);
      }
      seen.current = new Set(pending.map((x) => x.id));
    }
    if (s.ok) setServices(s.data.services);
    if (st.ok) setStats(st.data);
    if (ds.ok) setDatasets(ds.data.datasets);
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const me = await api<{ account: Account | null; role: string; address: string }>("/api/market/account");
      if (!live) return;
      if (!me.ok || me.data.role !== "vendor" || !me.data.account) return router.replace("/welcome?role=vendor&mode=login");
      setAccount(me.data.account);
      setAddress(me.data.address);
      await refresh();
    })();
    return () => {
      live = false;
    };
  }, [router, refresh]);

  // Live updates: check for new requests every 5 seconds while this page is open.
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

  const onChange = (o: Order) => {
    setOrders((list) => list.map((x) => (x.id === o.id ? o : x)));
    void refresh();
  };

  if (!account) return <p className="px-6 py-24 text-center font-mono text-sm text-ink-soft">Opening your vendor desk…</p>;

  const inTab = (id: TabId) => (id === "all" ? orders : orders.filter((o) => (TABS.find((t) => t.id === id)?.match as readonly string[]).includes(o.status)));
  const shown = inTab(tab);
  const defaultCategory: Category = account.category && CATEGORIES.some((c) => c.id === account.category) ? account.category : "GENERAL";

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
          <span className="border border-verified px-2.5 py-1 text-verified">{t("VENDOR")}</span>
          <LangToggle />
          <RoleSwitch role="vendor" />
          <span className="border border-line px-2.5 py-1">{t("TESTNET · DemoINR has no value")}</span>
          <span className="border border-line px-2.5 py-1 text-ink">{short(address)}</span>
          <ProfileMenu role="vendor" />
        </div>
      </header>

      {toast && (
        <div role="status" className="fixed top-4 left-1/2 z-50 -translate-x-1/2 border-[3px] border-ink bg-verified px-5 py-3 text-sm font-medium text-paper shadow-[5px_5px_0_0_var(--ink)]">
          {toast}{" "}
          <button type="button" onClick={() => { setTab("requests"); setToast(""); }} className="ml-2 underline">
            View
          </button>
        </div>
      )}

      <main className="mx-auto w-full max-w-[1640px] space-y-6 px-6 pb-20 sm:px-10">
        <VerifyBusiness />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.04em] text-ink">{account.org}</h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-soft">
              AI agents send you requests here. <strong className="text-ink">Accept</strong>, do the work, <strong className="text-ink">deliver</strong>, and you are paid when the owner approves. The buyer&apos;s money is already locked in escrow.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Waiting for you" value={String(inTab("requests").length)} sub="new requests" tone={inTab("requests").length ? "text-review" : "text-ink"} />
          <Stat label="In escrow" value={amountText(stats?.locked ?? 0)} sub="locked for your jobs" />
          <Stat label="Paid to you" value={amountText(stats?.paid ?? 0)} sub={`${stats?.completed ?? 0} finished jobs`} tone="text-verified" />
          <Stat
            label="Your track record"
            value={stats?.acceptanceRate == null ? "New" : `${stats.acceptanceRate}%`}
            sub={stats?.avgResponseMs == null ? "no replies yet" : `accepted · replies in ${timeLeft(stats.avgResponseMs)}`}
          />
        </div>

        <NegotiationInbox />

        <div role="tablist" aria-label="Your work" className="flex flex-wrap gap-2 border-b-2 border-ink pb-3">
          {TABS.map((tb) => {
            const n = tb.id === "services" ? services.length : tb.id === "activity" || tb.id === "insights" || tb.id === "market" ? null : inTab(tb.id).length;
            return (
              <button
                key={tb.id}
                type="button"
                role="tab"
                aria-selected={tab === tb.id}
                onClick={() => setTab(tb.id)}
                className={`border-2 border-ink px-4 py-2 text-sm font-medium ${tab === tb.id ? "bg-ink text-paper" : "bg-paper-raised text-ink hover:bg-paper"}`}
              >
                {t(tb.label)} {n !== null && <span className="ml-1 font-mono text-xs opacity-70">{n}</span>}
              </button>
            );
          })}
        </div>

        {tab === "insights" ? (
          <InsightsPanel
            services={services}
            now={now}
            onSaved={(s) => setServices((list) => list.map((x) => (x.id === s.id ? s : x)))}
            onSearch={(q) => {
              setMarketQuery(q);
              setTab("market");
            }}
          />
        ) : tab === "market" ? (
          <MarketPanel key={marketQuery} initialQuery={marketQuery} onInsights={() => setTab("insights")} />
        ) : tab === "activity" ? (
          <section aria-label="Activity">
            <p className="mb-4 max-w-xl text-sm text-ink-soft">Everything that happened on your orders, newest first. Tap an item to open that order.</p>
            <ActivityFeed role="vendor" now={now} refreshKey={tick} onOpen={(id) => { setTab("all"); setOpen(id); }} />
          </section>
        ) : tab === "services" ? (
          <ServicesPanel
            services={services}
            defaultCategory={defaultCategory}
            startOpen={services.length === 0}
            onSaved={(s) => setServices((list) => (list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [...list, s]))}
          />
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-3 border-2 border-dashed border-line-strong px-6 py-12 text-center">
            <GuardianBot className="pointer-events-none aspect-[560/720] h-28" />
            <p className="font-display text-xl font-semibold tracking-[-0.03em] text-ink">
              {tab === "requests" ? "No new requests yet" : "Nothing here yet"}
            </p>
            <p className="max-w-md text-sm text-ink-soft">
              {tab === "requests"
                ? services.length === 0
                  ? "First add a service so owners can find you."
                  : "When an owner's agent buys from you, it appears here. To try it end to end, log in as an owner in another browser profile and buy your own listing with a different wallet."
                : "Jobs move here as you work on them."}
            </p>
            {tab === "requests" && services.length === 0 && (
              <button type="button" onClick={() => setTab("services")} className="border-2 border-ink bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-authority">
                Add your first service
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-4">
            {shown.map((o) => (
              <OrderCard key={o.id} order={o} now={now} open={open === o.id} onToggle={() => setOpen(open === o.id ? null : o.id)} onChange={onChange} />
            ))}
          </ul>
        )}

        {["requests", "work", "delivered", "done", "all"].includes(tab) && orders.length > 0 && (
          <section aria-label="Recent activity" className="sketch-card sketch-card-sm bg-paper-raised p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-ink">Recent activity</h2>
              <button type="button" onClick={() => setTab("activity")} className="text-sm text-ink-soft underline">
                See all
              </button>
            </div>
            <ActivityFeed role="vendor" now={now} limit={5} refreshKey={tick} onOpen={(id) => { setTab("all"); setOpen(id); }} />
          </section>
        )}

        {datasets.length > 0 && (
          <section aria-label="Authorized datasets" className="border-2 border-ink bg-paper-raised p-4">
            <h2 className="font-mono text-[0.7rem] text-ink-soft uppercase">Authorized dataset shares from buyers</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {datasets.map((d) => (
                <li key={d.id} className="border border-line bg-paper p-3">
                  <p className="font-medium text-ink">{d.title}</p>
                  <p className="text-xs text-ink-soft">Permitted fields: {d.fieldsAllowed.join(", ")} · SHA-256 #{d.sha256.slice(0, 12)}…</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {stats && Object.keys(stats.byCategory).length > 0 && (
          <section aria-label="Reputation" className="border-2 border-ink bg-paper-raised p-4">
            <h2 className="font-mono text-[0.7rem] text-ink-soft uppercase">Your record by category (from real jobs)</h2>
            <ul className="mt-2 flex flex-wrap gap-3 text-sm">
              {Object.entries(stats.byCategory).map(([c, v]) => (
                <li key={c} className="border border-line px-3 py-1.5">
                  {categoryLabel(c as Category)}: <span className="text-verified">{v.paid} paid</span>, <span className="text-ink-soft">{v.rejected} sent back</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
