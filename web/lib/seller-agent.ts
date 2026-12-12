/**
 * The seller's own agent. Pure rules, no storage, no AI: from the listing's prices and today's business
 * situation it decides how low it will go and how fast it gives way. It never goes below the seller's lowest price.
 */
export type SellerRules = {
  /** How much is on hand. */
  stock: "high" | "normal" | "low";
  /** How full the order book is. */
  busy: "free" | "normal" | "busy";
  /** Give a little more on orders of at least this many pieces. 0 means never. */
  bulkFrom: number;
  /** New orders: the agent takes them when free, or the seller answers each one. */
  orders?: "auto" | "manual";
};

export const NORMAL_RULES: SellerRules = { stock: "normal", busy: "normal", bulkFrom: 20 };

/** The AI's own view of how much room to keep, 0 to 1, with a short reason. */
export type Judgment = { hold: number; why: string };

export type Stance = {
  /** True when the AI's view was blended with the rules, half and half. */
  judged: boolean;
  /** The lowest this agent accepts today, per piece. Between the seller's lowest price and the asking price. */
  floor: number;
  /** How late it gives way: 1 is early and easy, above 2 is late and firm. */
  speed: number;
  /** What the seller's agent tells the buyer. It never mentions a private number. */
  pitch: string;
};

export function cleanRules(raw: unknown): SellerRules {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<SellerRules>;
  const bulk = Math.round(Number(r.bulkFrom));
  return {
    stock: r.stock === "high" || r.stock === "low" ? r.stock : "normal",
    busy: r.busy === "free" || r.busy === "busy" ? r.busy : "normal",
    bulkFrom: Number.isFinite(bulk) && bulk > 0 ? Math.min(1000, bulk) : 0,
    orders: r.orders === "manual" ? "manual" : "auto",
  };
}

export function sellerStance(ask: number, lowest: number, rules: SellerRules, quantity = 1, ai?: Judgment): Stance {
  const bulk = rules.bulkFrom > 0 && quantity >= rules.bulkFrom;
  // The share of the room between the two prices that the agent keeps for itself today.
  let hold = 0.25;
  hold += rules.stock === "high" ? -0.2 : rules.stock === "low" ? 0.25 : 0;
  hold += rules.busy === "free" ? -0.1 : rules.busy === "busy" ? 0.25 : 0;
  if (bulk) hold -= 0.15;
  hold = Math.min(0.8, Math.max(0, hold));
  // Half from the seller's rules, half from the AI's own judgment.
  if (ai) hold = (hold + Math.min(0.9, Math.max(0, ai.hold))) / 2;
  const floor = Math.min(ask, Math.max(lowest, Math.round((lowest + (ask - lowest) * hold) * 100) / 100));
  const why = [
    rules.stock === "high" ? "we have plenty in stock" : rules.stock === "low" ? "stock is limited" : "",
    rules.busy === "free" ? "we can start at once" : rules.busy === "busy" ? "our order book is full" : "",
    bulk ? "this is a bulk order" : "",
  ].filter(Boolean);
  const line = why.join(", ");
  const tail = hold <= 0.15 ? "so there is good room on price" : hold >= 0.45 ? "so the price can move only a little" : "so there is some room on price";
  const ruled = line ? `${line[0].toUpperCase()}${line.slice(1)}, ${tail}.` : "Business is normal today, so there is some room on price.";
  return { floor, speed: Math.round((1.1 + hold * 1.8) * 100) / 100, judged: !!ai, pitch: ai?.why ? `${ruled} ${ai.why.replace(/\.$/, "")}.` : ruled };
}
