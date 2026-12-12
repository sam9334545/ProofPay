import type { Category } from "@/lib/agents";
import { canonical, sha256, type Service } from "@/lib/market";
import { trustScore, type Badge } from "@/lib/search";
import { sellerStance, type Judgment, type Stance } from "@/lib/seller-agent";

/**
 * Agent-to-agent negotiation. Pure functions, no storage, no AI: the numbers come from a fixed strategy so every
 * limit can be tested. An agent only ever proposes a price. The Guardian still decides whether the order may exist.
 *
 * Cost: shortlisting n listings is O(n log k) with a size-k heap (k = 3). Bargaining is O(k * R) rounds. Nothing here is O(n^2).
 */

export const SHORTLIST_SIZE = 3;
/** Three rounds each at most, so one request never costs more than 18 short messages. */
export const MAX_ROUNDS = 3;
export const NEGOTIATION_TTL_MS = 10 * 60_000;
/** The buyer's first offer, as a share of the asking price. */
export const OPENING_SHARE = 0.6;

/** note is fixed wording and is covered by the hash. say is optional friendlier wording added later and is not part of the record. */
export type Round = { from: "buyer" | "vendor"; price: number; note: string; at: number; hash: string; say?: string };
export type Question = { key: string; text: string; vendors: string[] };
export type ThreadState = "OPEN" | "AGREED" | "NO_DEAL" | "ESCALATED" | "DECLINED";
export type Thread = {
  serviceId: string;
  vendor: string;
  vendorName: string;
  title: string;
  ask: number;
  score: number;
  state: ThreadState;
  rounds: Round[];
  /** Price both sides reached (AGREED), or the offer waiting for the vendor's approval (ESCALATED). */
  price?: number;
  reason: string;
  /** What the buyer told this vendor in answer to its questions. */
  answers?: { q: string; a: string }[];
  /** What the seller's agent says about today, when it bargains by rules. */
  pitch?: string;
  /** Half of this seller agent's decision came from the AI. */
  judged?: boolean;
  /** A real seller with its own login, not a [DEMO] one. */
  live?: boolean;
};
export type NegotiationStatus = "QUESTIONS" | "AGREED" | "ESCALATED" | "FAILED" | "CANCELLED" | "EXPIRED" | "ORDERED";
export type Negotiation = {
  id: string;
  owner: string;
  agentId: string;
  agentName: string;
  task: string;
  category: Category;
  status: NegotiationStatus;
  /** The most the agent may ever pay. Fixed when the negotiation starts. */
  ceiling: number;
  maxRounds: number;
  createdAt: number;
  expiresAt: number;
  threads: Thread[];
  /** The winning thread, once there is a deal. */
  chosen?: { serviceId: string; vendor: string; price: number; floor: number; transcriptHash: string };
  /** Why this vendor beat the others, in one line for the owner. */
  why?: string;
  /** Soft flags for the owner, such as a price far from the market. They never approve or block anything. */
  warnings?: string[];
  /** While status is QUESTIONS: what the agent still needs from its owner. Bargaining has not started. */
  questions?: Question[];
  /** The owner's answers so far, by question key. */
  answers?: Record<string, string>;
  orderId?: string;
  /** When both sides' screens start playing the messages. */
  liveAt?: number;
  /** The owner chose autonomous: if a seller says no, the agent moves to the next one. */
  auto?: boolean;
  /** Sellers already ordered from who said no, by listing id. */
  tried?: string[];
};

/* ------------------------------------------------------------------ heap */

/** Keeps the k best items by score (higher is better) in O(n log k). */
export function topK<T>(items: Iterable<T>, k: number, score: (t: T) => number): T[] {
  if (k <= 0) return [];
  const heap: { s: number; t: T }[] = []; // min-heap on score
  const up = (i: number) => {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].s <= heap[i].s) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const down = (i: number) => {
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < heap.length && heap[l].s < heap[m].s) m = l;
      if (r < heap.length && heap[r].s < heap[m].s) m = r;
      if (m === i) break;
      [heap[m], heap[i]] = [heap[i], heap[m]];
      i = m;
    }
  };
  for (const t of items) {
    const s = score(t);
    if (heap.length < k) {
      heap.push({ s, t });
      up(heap.length - 1);
    } else if (s > heap[0].s) {
      heap[0] = { s, t };
      down(0);
    }
  }
  return heap.sort((a, b) => b.s - a.s).map((h) => h.t);
}

/* -------------------------------------------------------------- strategy */

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What the vendor would take at the moment, at the very least. Equal to the ask when the listing is not negotiable. */
export const floorOf = (s: Pick<Service, "price" | "floorPrice">) => (s.floorPrice !== undefined && s.floorPrice > 0 && s.floorPrice <= s.price ? s.floorPrice : s.price);

/** The buyer concedes from its opening toward its limit. Never beyond the limit. */
export function buyerOffer(i: number, R: number, ask: number, limit: number): number {
  const top = Math.min(ask, limit);
  const open = Math.min(top, ask * OPENING_SHARE);
  return round2(open + (top - open) * Math.pow(i / R, 1.5));
}

/** The vendor concedes from its ask toward its floor. Never below the floor. */
export function vendorCounter(i: number, R: number, ask: number, floor: number, speed = 1.5): number {
  return round2(Math.max(floor, ask - (ask - floor) * Math.pow(i / R, speed)));
}

/** The three parts of a seller's score, out of 50 (price), 20 (speed) and 30 (track record). */
export function scoreParts(s: Service, badge: Badge | undefined, ceiling: number): { price: number; speed: number; record: number } {
  const price = 1 - Math.min(1, floorOf(s) / Math.max(ceiling, 0.01));
  const speed = 1 - Math.min(1, s.turnaroundHours / 168);
  // Real paid jobs count first; a [DEMO] seller with none is ranked by its sample rating (3.0 to 5.0).
  const record = badge?.paid ? Math.min(1, trustScore(badge) / 30) : s.sample ? Math.max(0, Math.min(1, (s.sample.rating - 3) / 2)) : badge ? Math.min(1, trustScore(badge) / 30) : 0;
  return { price: 50 * price, speed: 20 * speed, record: 30 * record };
}

/** A single score for ranking: cheaper, faster and better regarded is better. 0 to 1. */
export function utility(s: Service, badge: Badge | undefined, ceiling: number): number {
  const p = scoreParts(s, badge, ceiling);
  return (p.price + p.speed + p.record) / 100;
}

const link = (prev: string, r: Omit<Round, "hash">) => sha256(canonical({ prev, ...r }));

export type StartInput = {
  id: string;
  owner: string;
  agentId: string;
  agentName: string;
  task: string;
  category: Category;
  ceiling: number;
  maxRounds?: number;
  now: number;
  services: Service[];
  badges: Map<string, Badge>;
  /** The Guardian pre-check: may this agent buy this listing at this price at all? */
  allowed: (s: Service, price: number) => boolean;
  minTrust?: number;
  /** Answers the owner already gave, by question key. */
  answers?: Record<string, string>;
  createdAt?: number;
  /** A vendor the owner named. It is always shortlisted and, if it agrees, chosen. */
  prefer?: string;
  /** Buying several of something: every price and floor is for this many pieces. */
  quantity?: number;
  /** The AI half of each seller agent's decision, by listing id. */
  judgments?: Map<string, Judgment>;
  /** Keep one of the three places for a real seller, so they take part even with no track record yet. */
  seatLive?: boolean;
};

export const questionKey = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 100);

/** Shortlists the best few vendors and bargains with each of them, to the end. */
export function negotiate(inp: StartInput): Negotiation {
  const R = Math.max(1, Math.min(MAX_ROUNDS, Math.round(inp.maxRounds ?? MAX_ROUNDS)));
  const neg: Negotiation = {
    id: inp.id,
    owner: inp.owner,
    agentId: inp.agentId,
    agentName: inp.agentName,
    task: inp.task,
    category: inp.category,
    status: "FAILED",
    ceiling: round2(inp.ceiling),
    maxRounds: R,
    createdAt: inp.createdAt ?? inp.now,
    expiresAt: inp.now + NEGOTIATION_TTL_MS,
    threads: [],
    ...(inp.answers && Object.keys(inp.answers).length ? { answers: inp.answers } : {}),
  };

  const q = Math.max(1, Math.round(inp.quantity ?? 1));
  // A seller with its own agent decides today's lowest price from its rules before the talking starts.
  const stances = new Map<string, Stance>();
  const offered = inp.services.map((s) => {
    const stance = s.agent && s.floorPrice !== undefined ? sellerStance(s.price, floorOf(s), s.agent, q, inp.judgments?.get(s.id)) : null;
    if (stance) stances.set(s.id, stance);
    if (q === 1 && !stance) return s;
    const low = stance?.floor ?? s.floorPrice;
    return { ...s, price: s.price * q, ...(low !== undefined ? { floorPrice: low * q } : {}) };
  });
  const eligible = offered.filter(
    (s) =>
      s.active &&
      s.category === inp.category &&
      s.vendor !== inp.owner &&
      floorOf(s) <= neg.ceiling &&
      (inp.minTrust === undefined || trustScore(inp.badges.get(s.vendor) ?? { paid: 0, acceptancePct: null, replyMs: null, isNew: true }) >= inp.minTrust) &&
      inp.allowed(s, floorOf(s))
  );
  const rank = (s: Service) => utility(s, inp.badges.get(s.vendor), neg.ceiling);
  const wanted = inp.prefer ? topK(eligible.filter((s) => s.vendor === inp.prefer), 1, rank) : [];
  const seat = inp.seatLive && !wanted.length ? topK(eligible.filter((s) => !s.demo), 1, rank) : [];
  const first = [...wanted, ...seat];
  const top = [...first, ...topK(eligible.filter((s) => !first.includes(s)), SHORTLIST_SIZE - first.length, rank)];

  // Ask only what is needed: questions from the vendors that made the shortlist, each asked once, only if not answered yet.
  const asked = new Map<string, Question>();
  for (const svc of top) {
    for (const text of (svc.questions ?? []).slice(0, 2)) {
      const key = questionKey(text);
      if (!key || inp.answers?.[key]?.trim()) continue;
      const q = asked.get(key) ?? { key, text: text.slice(0, 100), vendors: [] };
      q.vendors.push(svc.vendorName);
      asked.set(key, q);
    }
  }
  if (asked.size) {
    neg.status = "QUESTIONS";
    neg.questions = [...asked.values()];
    neg.why = "Before bargaining, the agent needs a little more detail from you.";
    return neg;
  }

  let best: { thread: Thread; price: number } | null = null;
  for (const svc of top) {
    const floor = floorOf(svc);
    const limit = Math.min(neg.ceiling, svc.price);
    const thread: Thread = { serviceId: svc.id, vendor: svc.vendor, vendorName: svc.vendorName, title: svc.title, ask: svc.price, score: round2(utility(svc, inp.badges.get(svc.vendor), neg.ceiling)), state: "OPEN", rounds: [], reason: "", ...(stances.has(svc.id) ? { pitch: stances.get(svc.id)!.pitch, judged: stances.get(svc.id)!.judged } : {}), ...(inp.seatLive && !svc.demo ? { live: true } : {}), ...(svc.questions?.length ? { answers: svc.questions.slice(0, 2).map((q) => ({ q, a: (inp.answers?.[questionKey(q)] ?? "").slice(0, 200) })) } : {}) };
    let prev = sha256(`${neg.id}|${svc.id}`);
    const add = (from: Round["from"], price: number, note: string) => {
      const r = { from, price, note, at: inp.now };
      const hash = link(prev, r);
      prev = hash;
      thread.rounds.push({ ...r, hash });
    };
    for (let i = 1; i <= R; i++) {
      const offer = buyerOffer(i, R, svc.price, limit);
      const counter = vendorCounter(i, R, svc.price, floor, stances.get(svc.id)?.speed);
      // A thread that can no longer beat the deal already in hand is dropped early.
      if (best && counter >= best.price) {
        thread.state = "NO_DEAL";
        thread.reason = "Dropped: another vendor already had a better price.";
        break;
      }
      add("buyer", offer, i === 1 ? "Opening offer." : "Raised the offer.");
      if (offer >= counter && offer >= floor) {
        if (svc.autoNegotiate === false) {
          thread.state = "ESCALATED";
          thread.price = offer;
          thread.reason = "Good offer. Waiting for the vendor to approve.";
        } else {
          // With only a few rounds the buyer can overshoot, so the two meet halfway. Never above the
          // buyer's offer and never below what the seller would take.
          const deal = round2((offer + counter) / 2);
          add("vendor", deal, "Accepted.");
          thread.state = "AGREED";
          thread.price = deal;
          thread.reason = "Agreed within the vendor's rules.";
          const preferred = !!best && best.thread.vendor === inp.prefer;
          if (!best || (!preferred && deal < best.price)) best = { thread, price: deal };
        }
        break;
      }
      add("vendor", counter, "Counter offer.");
    }
    if (thread.state === "OPEN") {
      thread.state = "NO_DEAL";
      thread.reason = "No agreement inside the budget and the round limit.";
    }
    neg.threads.push(thread);
  }

  if (best) {
    const t = best.thread;
    const svc = top.find((s) => s.id === t.serviceId)!;
    neg.status = "AGREED";
    neg.chosen = { serviceId: t.serviceId, vendor: t.vendor, price: best.price, floor: best.price, transcriptHash: t.rounds[t.rounds.length - 1].hash };
    const others = neg.threads.filter((x) => x !== t).length;
    neg.why = t.vendor === inp.prefer ? `You asked for ${t.vendorName}; it agreed to ${best.price}.` : `${t.vendorName} gave the lowest agreed price (${best.price}) among ${others + 1} shortlisted, with ${svc.turnaroundHours}h turnaround.`;
  } else if (neg.threads.some((t) => t.state === "ESCALATED")) {
    neg.status = "ESCALATED";
    neg.why = "Waiting for a vendor to approve the offer.";
  } else {
    neg.status = "FAILED";
    neg.why = neg.threads.length ? "No shortlisted vendor would meet the price limit." : "No vendor fits this agent's category and limits.";
  }
  return neg;
}
