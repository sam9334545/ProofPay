import assert from "node:assert/strict";
import { test } from "node:test";
import { createAgent, revokeCascade, type Agent, type Draft } from "../lib/agents.ts";
import { layoutLineage, type LNode, type OrderLite } from "../lib/lineage.ts";

const T0 = 1_700_000_000_000;
const d = (o: Partial<Draft> = {}): Draft => ({ task: "job", category: "RESEARCH", budget: 1000, parentId: null, ttlHours: 24, ...o });
function build(shape: number[]) {
  // shape[i] = number of helpers under root i (all under the first root's tree only when > 0)
  let agents: Agent[] = [];
  for (const helpers of shape) {
    const r = createAgent(agents, d({ budget: 5000 }), "manual", T0 + agents.length);
    assert.ok(!("error" in r));
    if ("error" in r) throw new Error(String(r.error));
    agents = r.agents;
    for (let i = 0; i < helpers; i++) {
      const h = createAgent(agents, d({ budget: 100, parentId: r.agent.id }), "manual", T0 + 100 + agents.length);
      if ("error" in h) throw new Error(String(h.error));
      agents = h.agents;
    }
  }
  return agents;
}
const overlap = (a: LNode, b: LNode) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const noOverlaps = (nodes: LNode[]) => nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => assert.equal(overlap(a, b), false, `${a.id} overlaps ${b.id}`)));
const order = (agentId: string, i: number, status = "RELEASED"): OrderLite => ({ id: `or_${agentId}_${i}`, agentId, status, amount: 10, vendorName: "V", serviceTitle: "S" });

for (const [name, shape] of [["one agent", [0]], ["one root and five helpers", [5]], ["three roots, nine helpers (twelve agents)", [3, 3, 3]]] as const) {
  test(`layout has no overlaps: ${name}`, () => {
    const agents = build([...shape]);
    const orders = agents.flatMap((a) => [order(a.id, 1), order(a.id, 2, "BLOCKED"), order(a.id, 3, "PENDING")]);
    const l = layoutLineage(agents, orders, T0);
    assert.equal(l.nodes.filter((n) => n.kind === "agent").length, agents.length);
    noOverlaps(l.nodes);
    assert.ok(l.nodes.every((n) => n.x >= 0 && n.x + n.w <= l.width + 1));
  });
}

test("a parent is centred over its children, and every edge has both ends", () => {
  const agents = build([3]);
  const l = layoutLineage(agents, [], T0);
  const root = l.nodes.find((n) => n.kind === "agent" && !n.parent)!;
  const helpers = l.nodes.filter((n) => n.kind === "agent" && n.parent === root.id);
  const mid = (helpers[0].x + helpers.at(-1)!.x + helpers.at(-1)!.w) / 2;
  assert.ok(Math.abs(root.x + root.w / 2 - mid) < 1);
  const ids = new Set(l.nodes.map((n) => n.id));
  assert.ok(l.edges.every((e) => ids.has(e.from) && ids.has(e.to)));
});

test("blocked orders stay visible and are drawn dashed; extra orders are counted, not drawn", () => {
  const agents = build([0]);
  const id = agents[0].id;
  const orders = [...Array.from({ length: 8 }, (_, i) => order(id, i)), order(id, 99, "BLOCKED")];
  const l = layoutLineage(agents, orders, T0);
  assert.equal(l.nodes.filter((n) => n.kind === "order").length, 4);
  assert.ok(l.nodes.some((n) => n.kind === "order" && n.state === "blocked"));
  assert.ok(l.edges.some((e) => e.dashed && e.tone === "blocked"));
  assert.equal(l.hidden, 5);
});

test("revoking a helper greys its subtree and states are right", () => {
  const agents = build([2]);
  const root = agents[0];
  const gone = revokeCascade(agents, agents[1].id);
  const l = layoutLineage(gone, [], T0);
  const byId = (id: string) => l.nodes.find((n) => n.id === id)!;
  assert.equal((byId(agents[1].id) as { state: string }).state, "revoked");
  assert.equal((byId(root.id) as { state: string }).state, "unsigned");
  assert.equal(l.edges.find((e) => e.to === agents[1].id)!.tone, "revoked");
  const later = layoutLineage(agents, [], T0 + 48 * 3_600_000);
  assert.equal((later.nodes.find((n) => n.id === root.id) as { state: string }).state, "expired");
});
