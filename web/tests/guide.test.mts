import { test } from "node:test";
import assert from "node:assert/strict";
import { demoProgress, dashboardScene, exploreScene, guideMode, landing } from "../lib/guide.ts";

const svc = [
  { id: "c", demo: true, title: "Q3 Customer Dataset Cleaning [DEMO]" },
  { id: "s", demo: true, title: "4K Streaming Team Bundle [DEMO]" },
] as never;
const a = (extra = {}) => ({ id: "A", name: "Agent A (Acme)", status: "active", ...extra });
const b = (extra = {}) => ({ id: "B", name: "Helper B", status: "active", ...extra });
const legit = (extra = {}) => ({ id: "o1", agentId: "A", serviceId: "c", status: "PROPOSED", ...extra });
const blocked = { id: "o0", agentId: "B", serviceId: "s", status: "BLOCKED" };
const scene = (agents: unknown[], orders: unknown[], extra: { demoOpen?: boolean; signing?: boolean; demoEnabled?: boolean; voiceDone?: boolean; shopDone?: boolean; explored?: boolean } = {}) =>
  dashboardScene(demoProgress(agents as never, orders as never, svc), { demoEnabled: true, demoOpen: true, signing: false, voiceDone: true, shopDone: true, explored: true, ...extra }, agents as never, orders as never);

const signed = { capsule: { hash: "0x1" } };
const revoked = b({ ...signed, status: "revoked" });

test("first asks the judge to open the guided demo", () => {
  assert.deepEqual(scene([], [], { demoOpen: false }).targets, ["demo-toggle"]);
});

test("walks the seven demo steps in order", () => {
  const cases: [unknown[], unknown[], number, string][] = [
    [[], [], 1, "demo-setup"],
    [[a()], [], 1, "demo-sign-a"],
    [[a(signed)], [], 2, "demo-create-helper"],
    [[a(signed), b()], [], 2, "demo-sign-b"],
    [[a(signed), b(signed)], [], 3, "demo-block"],
    [[a(signed), b(signed)], [blocked], 4, "demo-revoke"],
    [[a(signed), revoked], [blocked], 5, "demo-propose"],
    [[a(signed), revoked], [blocked, legit()], 5, "order-fund"],
    [[a(signed), revoked], [blocked, legit({ status: "PENDING" })], 6, "demo-deliver"],
    [[a(signed), revoked], [blocked, legit({ status: "SUBMITTED" })], 6, "order-release"],
    [[a(signed), revoked], [blocked, legit({ status: "RELEASED" })], 7, "demo-anchor"],
    [[a(signed), revoked], [blocked, legit({ status: "RELEASED", shareToken: "t" })], 7, "demo-verify"],
  ];
  for (const [agents, orders, n, target] of cases) {
    const s = scene(agents, orders);
    assert.equal(s.step, n + 2, target); // step 1 is the voice step, step 2 the agent shopping by itself
    assert.equal(s.total, 9);
    assert.equal(s.targets[0], target);
  }
});

test("turns serious after the blocked purchase", () => {
  assert.equal(scene([a(signed), b(signed)], [blocked]).mood, "stern");
});

test("points at the signing button while the signing window is open", () => {
  assert.deepEqual(scene([a()], [], { signing: true }).targets, ["sign-confirm"]);
});

test("celebrates when the proof is anchored and shared", () => {
  const s = scene([a(signed), revoked], [blocked, legit({ status: "RELEASED", shareToken: "t", anchors: [{}] })]);
  assert.equal(s.mood, "cheer");
  assert.equal(s.showcase, true);
  assert.ok((s.lines?.length ?? 0) >= 2);
});

test("without demo mode it guides the three basic steps instead", () => {
  const s1 = scene([], [], { demoEnabled: false });
  assert.deepEqual(s1.targets, ["new-agent"]);
  assert.ok((s1.lines?.length ?? 0) >= 2, "non-demo step 1 gives clear instructions");
  assert.deepEqual(scene([a(signed)], [], { demoEnabled: false }).targets, ["agent-job", "agent-shop"]);
  assert.deepEqual(scene([a(signed)], [legit()], { demoEnabled: false }).targets, ["order-release", "order-fund", "tab-orders"]);
  const doneNonDemo = scene([a(signed)], [legit({ status: "RELEASED" })], { demoEnabled: false });
  assert.equal(doneNonDemo.showcase, true);
});

const view = { w: 1440, h: 900 };
const hits = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (b: { x: number; y: number; w: number; h: number }, v = view) => b.x >= 0 && b.y >= 0 && b.x + b.w <= v.w && b.y + b.h <= v.h;

test("the robot lands beside the button, on screen and never on top of it", () => {
  const targets = [
    { x: 120, y: 520, w: 440, h: 48 }, // login button
    { x: 1200, y: 600, w: 170, h: 40 }, // right edge
    { x: 400, y: 20, w: 180, h: 40 }, // very top
    { x: 700, y: 850, w: 200, h: 40 }, // very bottom
  ];
  for (const target of targets) {
    const p = landing(target, view, () => 0);
    assert.ok(inside(p.robot), `robot on screen ${JSON.stringify([target, p])}`);
    assert.ok(inside(p.bubble), `bubble on screen ${JSON.stringify([target, p])}`);
    assert.ok(!hits(p.robot, target) && !hits(p.bubble, target), `covers the button ${JSON.stringify([target, p])}`);
  }
});

test("it picks the side that covers the fewest other buttons", () => {
  const target = { x: 600, y: 400, w: 160, h: 40 };
  assert.equal(landing(target, view, () => 0).side, "right");
  assert.equal(landing(target, view, (b) => (b.x >= target.x + target.w ? 3 : 0)).side, "left");
});

test("the voice step comes first and tells the visitor what to say", () => {
  const s = scene([], [], { voiceDone: false, demoOpen: false });
  assert.deepEqual(s.targets, ["voice-mic"]);
  assert.equal(s.step, 1);
  assert.match(s.lines!.join(" "), /I need data cleaning done, your budget is 5000/);
});

test("an agent made by voice and signed counts as the voice step done", () => {
  const spoke = { id: "V", name: "Cleaner", status: "active", via: "voice", capsule: { hash: "0x1" } };
  assert.deepEqual(scene([spoke], [], { voiceDone: false, demoOpen: false }).targets, ["demo-toggle"]);
});

test("the guide asks only on a first visit", () => {
  assert.equal(guideMode(null, false), "ask");
  assert.equal(guideMode(null, true), "off");
  assert.equal(guideMode("on", true), "on");
  assert.equal(guideMode("ask", true), "ask", "recalled by the visitor");
});

test("after the voice step the agent shops by itself, then the demo is offered", () => {
  const signed = { id: "A", name: "Cleaner", status: "active", via: "voice", capsule: { hash: "0x1" } };
  const s = scene([signed], [], { demoOpen: false, shopDone: false });
  assert.deepEqual(s.targets, ["agent-job", "agent-shop"]);
  assert.equal(s.step, 2);
  assert.deepEqual(scene([signed], [], { demoOpen: false }).targets, ["demo-toggle"]);
  assert.deepEqual(scene([signed], [], { demoEnabled: false, shopDone: false }).targets, ["agent-job", "agent-shop"]);
});

test("the Guardian first lets the visitor look around the dashboard, then carries on", () => {
  const waiting = scene([], [], { explored: false });
  assert.equal(waiting.explore, true);
  assert.deepEqual(waiting.targets, [], "it points at nothing while they look around");
  assert.equal(waiting.stay, true, "and it does not dim or block the page");
  assert.equal(scene([], [], { explored: false, signing: true }).explore, undefined, "an open signing window still comes first");
  assert.equal(scene([], [], { explored: true }).explore, undefined, "after Continue it moves on");
  for (const page of ["landing", "welcome", "dashboard"] as const) assert.equal(exploreScene(page).explore, true);
});
