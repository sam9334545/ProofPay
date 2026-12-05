import { CATEGORIES, categoryLabel, type Agent, type Category } from "@/lib/agents";
import type { Order } from "@/lib/market";
import type { Db } from "@/lib/market-store";

export type CategoryReputation = {
  category: Category;
  label: string;
  totalOrders: number;
  verifiedDeliveries: number;
  disputedOrders: number;
  splitSettledOrders: number;
  blockedAttempts: number;
  refundedOrDeclined: number;
  settledVolume: number;
  uniqueCounterparties: number;
  reliabilityPct: number | null;
  valueWeightedScore: number | null;
  evidenceOrderIds: string[];
};

export type AgentReputationProfile = {
  agentId: string;
  agentName: string;
  status: Agent["status"];
  agentWallet?: string;
  hasHistory: boolean;
  totalSettledVolume: number;
  uniqueVendors: number;
  categories: CategoryReputation[];
};

export type VendorReputationProfile = {
  vendor: string;
  vendorName: string;
  hasHistory: boolean;
  totalSettledVolume: number;
  uniqueBuyers: number;
  categories: CategoryReputation[];
};

function summarizeCategory(
  category: Category,
  orders: Order[],
  counterpartyOf: (o: Order) => string
): CategoryReputation {
  const verifiedDeliveries = orders.filter(
    (o) => o.status === "RELEASED" || (!!o.deliverable && o.deliverable.checks.every((c) => c.ok))
  ).length;
  const disputedOrders = orders.filter((o) => o.status === "DISPUTED" || !!o.dispute).length;
  const splitSettledOrders = orders.filter((o) => o.status === "SPLIT_SETTLED").length;
  const blockedAttempts = orders.filter((o) => o.status === "BLOCKED").length;
  const refundedOrDeclined = orders.filter((o) => o.status === "REFUNDED" || o.status === "DECLINED" || o.status === "EXPIRED").length;

  let settledVolume = 0;
  let weightedGood = 0;
  let weightedTotal = 0;
  const counterparties = new Set<string>();

  for (const o of orders) {
    if (o.status === "RELEASED") {
      settledVolume += o.amount;
      weightedGood += o.amount;
      weightedTotal += o.amount;
      counterparties.add(counterpartyOf(o));
    } else if (o.status === "SPLIT_SETTLED" && o.dispute) {
      const vp = o.dispute.vendorPayout ?? 0;
      settledVolume += vp;
      weightedGood += vp;
      weightedTotal += o.amount;
      counterparties.add(counterpartyOf(o));
    } else if (o.status === "REFUNDED" || o.status === "DECLINED" || o.status === "EXPIRED") {
      weightedTotal += o.amount;
    }
  }

  const completed = orders.filter((o) => o.status === "RELEASED" || o.status === "SPLIT_SETTLED" || o.status === "REFUNDED").length;
  const reliabilityPct = completed > 0 ? Math.round((orders.filter((o) => o.status === "RELEASED").length / completed) * 100) : null;
  const valueWeightedScore = weightedTotal > 0 ? Math.round((weightedGood / weightedTotal) * 100) : null;

  return {
    category,
    label: categoryLabel(category),
    totalOrders: orders.length,
    verifiedDeliveries,
    disputedOrders,
    splitSettledOrders,
    blockedAttempts,
    refundedOrDeclined,
    settledVolume: Math.round(settledVolume * 100) / 100,
    uniqueCounterparties: counterparties.size,
    reliabilityPct,
    valueWeightedScore,
    evidenceOrderIds: orders.slice(0, 12).map((o) => o.id),
  };
}

/**
 * Contextual, evidence-linked reputation (SKILL §5 Feature 10).
 * Per-skill breakdown weighted by settled DemoUSD volume and unique counterparties.
 * Cold start returns hasHistory: false ("No history") — never synthetic defaults.
 */
export function computeContextualReputation(db: Db, owner: string) {
  const mine = db.agents.filter((a) => a.owner === owner);
  const myOrders = db.orders.filter((o) => o.owner === owner);

  const agents: AgentReputationProfile[] = mine.map((a) => {
    const aOrders = myOrders.filter((o) => o.agentId === a.id);
    const categories = CATEGORIES.map((c) => c.id)
      .map((cat) => summarizeCategory(cat, aOrders.filter((o) => o.category === cat), (o) => o.vendor))
      .filter((s) => s.totalOrders > 0);
    const totalSettledVolume = Math.round(categories.reduce((sum, c) => sum + c.settledVolume, 0) * 100) / 100;
    const uniqueVendors = new Set(aOrders.filter((o) => o.status === "RELEASED" || o.status === "SPLIT_SETTLED").map((o) => o.vendor)).size;
    return {
      agentId: a.id,
      agentName: a.name,
      status: a.status,
      ...(a.agentWallet ? { agentWallet: a.agentWallet } : {}),
      hasHistory: aOrders.length > 0,
      totalSettledVolume,
      uniqueVendors,
      categories,
    };
  });

  // Cross-market vendor contextual reputation (excludes self-dealing).
  const vendorIds = [...new Set(db.orders.filter((o) => o.vendor !== o.owner).map((o) => o.vendor))];
  const vendors: VendorReputationProfile[] = vendorIds.map((vendor) => {
    const vOrders = db.orders.filter((o) => o.vendor === vendor && o.owner !== vendor);
    const vendorName = vOrders[0]?.vendorName ?? vendor;
    const categories = CATEGORIES.map((c) => c.id)
      .map((cat) => summarizeCategory(cat, vOrders.filter((o) => o.category === cat), (o) => o.owner))
      .filter((s) => s.totalOrders > 0);
    const totalSettledVolume = Math.round(categories.reduce((sum, c) => sum + c.settledVolume, 0) * 100) / 100;
    const uniqueBuyers = new Set(vOrders.filter((o) => o.status === "RELEASED" || o.status === "SPLIT_SETTLED").map((o) => o.owner)).size;
    return {
      vendor,
      vendorName,
      hasHistory: vOrders.length > 0,
      totalSettledVolume,
      uniqueBuyers,
      categories,
    };
  });

  return {
    derivedFromRealEvents: true as const,
    note: "Computed strictly from persisted Black Box events, escrow settlements, and disputes. Sybil-mitigated by counting unique settled counterparties and settled DemoUSD volume.",
    agents,
    vendors,
  };
}
