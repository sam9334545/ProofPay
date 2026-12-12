import { NextResponse, type NextRequest } from "next/server";
import { executeAutonomousAgentRun } from "@/lib/agent-runner";
import { seedLaptopMarket } from "@/lib/demo-market";
import { authed, bad, readJson, run } from "@/lib/market-api";
import { actOnOrder, listable, startNegotiation, vendorBadges } from "@/lib/market-ops";
import { floorOf, scoreParts } from "@/lib/negotiate";
import { sellerStance } from "@/lib/seller-agent";
import { judgeSellers, type Situation } from "@/lib/seller-judgment";
import { allowDb } from "@/lib/rate-limit";
import { RAM_CHOICES } from "@/lib/procure";

/**
 * Buying goods in two steps, so the owner sees the work before anything is ordered:
 * "plan" searches and bargains (nothing is bought); "place" orders the agreed deal and locks the money.
 */
export async function POST(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  if (!(await allowDb(`procure:${s.address}`, 200, 60 * 60_000))) return bad("Too many requests. Wait a moment.", 429);
  const body = await readJson(req, 4000);
  if (!body) return bad("Say what you want to buy.");
  const agentId = String(body.agentId ?? "").slice(0, 40);

  if (body.step === "plan") {
    const quantity = Math.round(Number(body.quantity));
    const ram = Number(body.ram);
    if (!(quantity >= 1 && quantity <= 1000)) return bad("Choose between 1 and 1000 laptops.");
    if (!RAM_CHOICES.includes(ram)) return bad("Choose 8, 16 or 32 GB.");
    const fits = (title: string) => title.includes(`${ram} GB`);
    // Pick the best three by rules alone, then ask the AI about only those three. So one request always
    // costs the same, whether there are a hundred sellers or a hundred thousand.
    const picked = await run(true, (db, now) => {
      if (process.env.DEMO_MODE === "1") seedLaptopMarket(db, now);
      // A trial run on a copy: nothing from it is saved.
      const trial = startNegotiation(structuredClone(db), s, { agentId, task: `${quantity} laptops, ${ram} GB`, quantity, only: (x) => fits(x.title), seatLive: true }, now);
      if (!trial.ok) return { ids: [] as string[], situations: [] as Situation[] };
      const list = db.services.filter((x) => x.active && x.category === "ELECTRONICS" && x.vendor !== s.address && fits(x.title));
      const middle = [...list].sort((a, b) => a.price - b.price)[Math.floor(list.length / 2)]?.price ?? 0;
      const ids = trial.data.threads.map((t) => t.serviceId);
      return {
        ids,
        situations: list
          .filter((x) => ids.includes(x.id) && x.agent)
          .map((x) => ({ id: x.id, ask: x.price, marketMiddle: middle, quantity, deliveryDays: Math.round(x.turnaroundHours / 24), stock: x.agent!.stock, workLoad: x.agent!.busy })),
      };
    });
    if (picked instanceof NextResponse) return picked;
    const judgments = await judgeSellers(picked.situations);
    const out = await run(true, (db, now) => {
      const res = startNegotiation(db, s, { agentId, task: `${quantity} laptops, ${ram} GB`, quantity, only: (x) => fits(x.title) && (!picked.ids.length || picked.ids.includes(x.id)), judgments, seatLive: true }, now);
      if (!res.ok) return { error: res.error };
      const n = res.data;
      const all = db.services.filter((x) => x.active && x.category === n.category && x.vendor !== s.address);
      const right = listable(db, all).filter((x) => fits(x.title));
      const inBudget = right.filter((x) => (x.agent && x.floorPrice !== undefined ? sellerStance(x.price, floorOf(x), x.agent, quantity).floor : floorOf(x)) * quantity <= n.ceiling);
      const badges = vendorBadges(db);
      return {
        talk: n,
        negotiationId: n.status === "AGREED" ? n.id : null,
        why: n.why ?? "",
        market: { sellers: all.length, rightModel: right.length, inBudget: inBudget.length, budget: n.ceiling },
        threads: n.threads.map((t) => {
          const svc = right.find((x) => x.id === t.serviceId);
          // Score on the whole order, so price is compared with the whole budget.
          const p = svc ? scoreParts({ ...svc, price: svc.price * quantity, floorPrice: floorOf(svc) * quantity }, badges.get(svc.vendor), n.ceiling) : null;
          return {
            vendorName: t.vendorName,
            ask: t.ask,
            price: t.price,
            agreed: t.state === "AGREED",
            chosen: n.chosen?.serviceId === t.serviceId,
            reason: t.reason,
            rounds: t.rounds.map((r) => ({ from: r.from, price: r.price })),
            rating: svc?.sample?.rating,
            hours: svc?.turnaroundHours,
            score: p ? Math.round(p.price + p.speed + p.record) : 0,
          };
        }),
      };
    });
    if (out instanceof NextResponse) return out;
    if ("error" in out) return bad(String(out.error), 409);
    return NextResponse.json(out);
  }

  if (body.step === "place") {
    const found = await run(false, (db) => {
      const n = db.negotiations.find((x) => x.id === String(body.negotiationId ?? "") && x.owner === s.address && x.agentId === agentId);
      return n?.status === "AGREED" && n.chosen ? { id: n.id, serviceId: n.chosen.serviceId, price: n.chosen.price, task: n.task, why: n.why ?? "Best deal." } : null;
    });
    if (found instanceof NextResponse) return found;
    if (!found) return bad("That offer has expired. Ask again.", 409);
    const result = await executeAutonomousAgentRun(agentId, s.address, { goal: found.task, autoFund: true, deal: { serviceId: found.serviceId, price: found.price, negotiationId: found.id, reason: found.why } });
    if (!result.order) return bad(result.decisionReason || "The order could not be placed.", 409);
    const orderId = result.order.id;
    // A [DEMO] seller confirms it has the order. Goods are never marked delivered or paid by themselves.
    await run(true, (db, now) => {
      const o = db.orders.find((x) => x.id === orderId && x.owner === s.address);
      const acct = o && db.accounts.find((a) => a.address === o.vendor && a.role === "vendor");
      if (process.env.DEMO_MODE === "1" && o && acct?.demo && o.status === "PENDING") actOnOrder(db, { address: o.vendor, role: "vendor" }, o.id, "accept", {}, now);
    });
    return NextResponse.json({ orderId, outcome: result.outcome, detail: result.decisionReason });
  }

  return bad("Unknown step.");
}
