import { allocated, childrenOf, isExpired, type Agent } from "./agents.ts";

/**
 * Lineage layout: who gave authority to whom, and what each agent bought.
 * Pure geometry (no React) so the shape can be tested: no overlaps, parents centred over children.
 */

export type OrderLite = { id: string; agentId: string; status: string; amount: number; vendorName: string; serviceTitle: string; reason?: string; verdict?: { reasons: string[] } };

export type AgentNode = {
  kind: "agent";
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  parent: string | null;
  agent: Agent;
  state: "live" | "suspended" | "revoked" | "expired" | "unsigned";
  given: number;
  spent: number;
  free: number;
};
export type OrderNode = { kind: "order"; id: string; x: number; y: number; w: number; h: number; parent: string; order: OrderLite; state: "paid" | "progress" | "blocked" | "closed" };
export type LNode = AgentNode | OrderNode;
export type Edge = { from: string; to: string; dashed: boolean; tone: "ok" | "blocked" | "revoked" };
export type Layout = { nodes: LNode[]; edges: Edge[]; width: number; height: number; hidden: number };

export const AGENT_W = 176;
export const AGENT_H = 74;
export const ORDER_W = 150;
export const ORDER_H = 54;
const GAP_X = 18;
const GAP_Y = 52;
/** Orders drawn per agent. The rest are counted, not drawn, so the map stays readable. */
export const MAX_ORDERS_SHOWN = 4;

const orderState = (status: string): OrderNode["state"] =>
  status === "RELEASED" || status === "SPLIT_SETTLED"
    ? "paid"
    : status === "BLOCKED"
      ? "blocked"
      : ["PROPOSED", "PENDING", "ACCEPTED", "SUBMITTED", "REJECTED", "DISPUTED"].includes(status)
        ? "progress"
        : "closed";

export function layoutLineage(agents: Agent[], orders: OrderLite[], now: number): Layout {
  const nodes: LNode[] = [];
  const edges: Edge[] = [];
  let hidden = 0;

  type Item = { agent?: Agent; order?: OrderLite };
  const kids = (a: Agent): Item[] => {
    const mine = orders.filter((o) => o.agentId === a.id);
    // Show the newest, but always keep blocked ones: they are the interesting ones.
    const shown = [...mine].reverse().sort((x, y) => Number(y.status === "BLOCKED") - Number(x.status === "BLOCKED")).slice(0, MAX_ORDERS_SHOWN);
    hidden += mine.length - shown.length;
    return [...childrenOf(agents, a.id).map((agent) => ({ agent })), ...shown.map((order) => ({ order }))];
  };

  const cache = new Map<string, number>();
  const measure = (a: Agent) => {
    for (const c of childrenOf(agents, a.id)) measure(c);
    const sub = kidsNoCount(a);
    cache.set(a.id, Math.max(AGENT_W + GAP_X, sub.reduce((s, k) => s + (k.agent ? cache.get(k.agent.id)! : ORDER_W + GAP_X), 0)));
  };
  const kidsNoCount = (a: Agent): Item[] => {
    const before = hidden;
    const r = kids(a);
    hidden = before;
    return r;
  };

  const roots = agents.filter((a) => !a.parentId || !agents.some((p) => p.id === a.parentId));
  roots.forEach(measure);

  const place = (a: Agent, left: number, depth: number, parentId: string | null) => {
    const w = cache.get(a.id)!;
    const given = allocated(agents, a.id);
    const spent = a.spent ?? 0;
    const state: AgentNode["state"] =
      a.status === "revoked"
        ? "revoked"
        : a.status === "suspended"
          ? "suspended"
          : isExpired(a, now)
            ? "expired"
            : a.capsule
              ? "live"
              : "unsigned";
    nodes.push({ kind: "agent", id: a.id, x: left + w / 2 - AGENT_W / 2, y: depth * (AGENT_H + GAP_Y), w: AGENT_W, h: AGENT_H, parent: parentId, agent: a, state, given, spent, free: Math.max(0, a.budget - given - spent) });
    if (parentId) edges.push({ from: parentId, to: a.id, dashed: false, tone: a.status === "revoked" ? "revoked" : "ok" });
    let x = left;
    for (const k of kids(a)) {
      if (k.agent) {
        place(k.agent, x, depth + 1, a.id);
        x += cache.get(k.agent.id)!;
      } else {
        const o = k.order!;
        const st = orderState(o.status);
        nodes.push({ kind: "order", id: o.id, x: x + (ORDER_W + GAP_X) / 2 - ORDER_W / 2, y: (depth + 1) * (AGENT_H + GAP_Y), w: ORDER_W, h: ORDER_H, parent: a.id, order: o, state: st });
        edges.push({ from: a.id, to: o.id, dashed: st === "blocked", tone: st === "blocked" ? "blocked" : a.status === "revoked" ? "revoked" : "ok" });
        x += ORDER_W + GAP_X;
      }
    }
  };

  let left = 0;
  for (const r of roots) {
    place(r, left, 0, null);
    left += cache.get(r.id)!;
  }
  const maxY = nodes.reduce((m, n) => Math.max(m, n.y + n.h), 0);
  return { nodes, edges, width: Math.max(left, AGENT_W + GAP_X), height: maxY, hidden };
}
