/** What the Guardian guide says next. Pure, so the tour can be tested without a browser. */
import type { Agent } from "@/lib/agents";
import type { Order, Service } from "@/lib/market";

export type Mood = "wave" | "point" | "cheer" | "stern";

export type Scene = {
  /** Changes whenever the instruction changes. */
  id: string;
  /** data-guide names, best first: the first one that is on screen gets the hand. */
  targets: string[];
  text: string;
  mood: Mood;
  step?: number;
  total?: number;
  /** Numbered things to do, shown under the text. */
  lines?: string[];
  /** Keep the instructions up while the button is in use, and do not dim the page. */
  stay?: boolean;
  /** The visitor can move on from this one by hand. */
  skippable?: "voice";
  /** A pause: the visitor looks around by themselves and presses Continue when ready. Nothing is pointed at. */
  explore?: boolean;
  /** Offers a one-click jump into the interactive Feature Showcase across all tabs. */
  showcase?: boolean;
};

/** "Look around first" scenes. Nothing is dimmed or blocked; the Guardian waits in the corner. */
export const exploreScene = (page: "landing" | "welcome" | "dashboard"): Scene => ({
  id: `explore:${page}`,
  targets: [],
  text:
    page === "landing"
      ? "Take your time. Scroll through the page and look around. Press Continue when you are ready and I will show you where to go next."
      : page === "welcome"
        ? "This is the sign-in page. Have a look around first. Press Continue when you are ready."
        : "This is your dashboard. Look around as much as you like. Press Continue when you are ready and I will walk you through it.",
  mood: "wave",
  stay: true,
  explore: true,
});

export type Mode = "ask" | "on" | "off";

/** Ask on the very first visit only. Later visits stay quiet until the visitor calls the Guardian. */
export function guideMode(session: string | null, seen: boolean): Mode {
  return session === "ask" || session === "on" || session === "off" ? session : seen ? "off" : "ask";
}

/** Where the guided demo has got to. Shared by the demo panel and the guide so they cannot disagree. */
export function demoProgress(agents: Agent[], orders: Order[], services: Service[]) {
  const agentA = agents.find((a) => a.name === "Agent A (Acme)");
  const helperB = agents.find((a) => a.name === "Helper B");
  const cleanSvc = services.find((s) => s.demo && s.title.startsWith("Q3 Customer Dataset Cleaning"));
  const streamSvc = services.find((s) => s.demo && s.title.startsWith("4K Streaming Team Bundle"));
  const blockedOrder = orders.find((o) => helperB && o.agentId === helperB.id && o.status === "BLOCKED");
  const legitOrder = orders.find((o) => agentA && o.agentId === agentA.id && cleanSvc && o.serviceId === cleanSvc.id);
  const done = [
    !!agentA?.capsule,
    !!helperB?.capsule,
    !!blockedOrder,
    !!helperB && helperB.status === "revoked",
    !!legitOrder && legitOrder.status !== "PROPOSED" && legitOrder.status !== "BLOCKED",
    !!legitOrder && legitOrder.status === "RELEASED",
    !!legitOrder && (legitOrder.anchors?.length ?? 0) > 0 && !!legitOrder.shareToken,
  ];
  return { agentA, helperB, cleanSvc, streamSvc, blockedOrder, legitOrder, done };
}

type Ui = { demoEnabled: boolean; demoOpen: boolean; signing: boolean; voiceDone: boolean; shopDone: boolean; explored: boolean };

export function dashboardScene(p: ReturnType<typeof demoProgress>, ui: Ui, agents: Agent[], orders: Order[]): Scene {
  // Step 1 is talking to the app; the steps below are numbered after it.
  // With the demo there is one more step: watching the agent shop by itself comes right after the voice step.
  const sh = ui.demoEnabled ? 1 : 0;
  const total = ui.demoEnabled ? 9 : 4;
  const say = (n: number, targets: string[], text: string, mood: Mood = "point", extra?: { lines?: string[]; showcase?: boolean }): Scene => ({
    id: `${n + 1 + sh}:${targets[0]}`,
    targets,
    text,
    mood,
    step: n + 1 + sh,
    total,
    ...(extra?.lines ? { lines: extra.lines } : {}),
    ...(extra?.showcase ? { showcase: true } : {}),
  });
  const shopping = (): Scene => ({
    id: "2:agent-job",
    targets: ["agent-job", "agent-shop"],
    text: "Now hand your agent a job: say what you need and what to spend, attach any file, link or brief, then press Assign. Then just watch: it finds sellers, bargains with three, locks the money and shows you every step.",
    lines: [
      "Type a job + amount (e.g. 'clean my data for 1000 rupees').",
      "Or click 'Run autonomously' / 'API / MCP' on the agent card.",
      "The Guardian checks every purchase before escrow locks.",
    ],
    mood: "cheer",
    step: 2,
    total,
  });
  const voiceDone = ui.voiceDone || agents.some((a) => a.via === "voice" && a.capsule);

  if (ui.signing) {
    const n = !voiceDone ? -sh : ui.demoEnabled && p.done[0] ? 2 : 1;
    return say(n, ["sign-confirm"], "Check the limits, then sign here. Signing is free and moves no money.");
  }

  if (!ui.explored) return exploreScene("dashboard");

  if (!voiceDone) {
    return {
      ...say(-sh, ["voice-mic"], "Our highlight: just talk to me. Try it like this."),
      lines: [
        "Press the green mic and allow the microphone.",
        'Say: "I need data cleaning done, your budget is 5000."',
        'Check what I understood, then say: "Yes, go ahead."',
        'No mic? Click the same sentence under "Try saying".',
      ],
      stay: true,
      skippable: "voice",
    };
  }

  if (!ui.demoEnabled) {
    if (!agents.some((a) => a.capsule)) {
      return say(1, ["new-agent"], "Start here: create an agent, set its budget and limits, then sign with your wallet.", "wave", {
        lines: [
          "Click '+ New agent' (or talk to the Guardian mic on the left).",
          "Pick category, DemoINR budget, per-tx cap, and owner-review rule.",
          "Sign the EIP-712 Mission Capsule limits with your wallet (free).",
        ],
      });
    }
    if (orders.length === 0) return shopping();
    if (!orders.some((o) => o.status === "RELEASED")) {
      return say(3, ["order-release", "order-fund", "tab-orders"], "Follow your order here: lock escrow, message the seller, check delivery, and release.", "point", {
        lines: [
          "If PROPOSED, click 'Lock DemoINR and send' to fund escrow.",
          "Use the private SHA-256 order thread to coordinate with the vendor.",
          "Check deliverables on SUBMITTED, then Release or Open Dispute Court.",
        ],
      });
    }
    return say(3, ["tab-activity"], "Done! Inspect the Black Box record, GST invoice, and explore every module.", "cheer", {
      lines: [
        "Download GST invoices or create a zero-login Public Verify receipt link.",
        "Explore Reputation, Datasets, Time Machine, Immune (SIM) & MCP keys.",
      ],
      showcase: true,
    });
  }

  const live = agents.some((a) => a.capsule && a.status === "active");
  if (!ui.demoOpen && live && !ui.shopDone && orders.length === 0) return shopping();
  if (!ui.demoOpen) return { id: "open", targets: ["demo-toggle"], text: "Now the full journey. Open the guided demo and I'll take you through it, button by button.", mood: "wave" };

  const { done, agentA, helperB, legitOrder } = p;
  if (!done[0]) {
    return agentA
      ? say(1, ["demo-sign-a"], "Agent A is ready. Sign its limits so it is allowed to spend.")
      : say(1, ["demo-setup"], "First, create the demo agent and two demo vendors. One click.", "wave");
  }
  if (!done[1]) {
    return helperB
      ? say(2, ["demo-sign-b"], "Sign the helper's smaller budget too.")
      : say(2, ["demo-create-helper"], "Agent A can hand part of its budget to a helper. Create it.");
  }
  if (!done[2]) {
    return say(3, ["demo-block"], "Now try something bad: make the helper buy streaming. Watch what I do.", "point", {
      lines: [
        "Click 'Simulate bad purchase (StreamFlix)' — wrong category for this agent.",
        "Open the BLOCKED order and click 'Verify real EVM revert' to see Solidity reject it too.",
      ],
    });
  }
  if (!done[3]) return say(4, ["demo-revoke"], "Blocked! Streaming is not allowed for this agent. Now revoke the helper.", "stern");
  if (!done[4]) {
    return legitOrder
      ? say(5, ["order-fund", "demo-open-order"], "I approved this one. Lock the money in escrow so the vendor can start.")
      : say(5, ["demo-propose"], "Now a proper purchase: data cleaning, inside the rules.", "cheer");
  }
  if (!done[5]) {
    return legitOrder?.status === "SUBMITTED"
      ? say(6, ["order-release", "demo-inspect"], "The work arrived. Check it, then release the payment. You decide, not the agent.")
      : say(6, ["demo-deliver"], "The money is held safely. Have the demo vendor deliver the work.");
  }
  if (!legitOrder?.shareToken) return say(7, ["demo-anchor"], "Last step: seal the record and make a public proof link.");
  return done[6]
    ? say(7, ["demo-verify"], "That's the whole flow! Open the public proof page or explore every module below.", "cheer", {
        lines: [
          "Open the zero-login verify link & test 'Try raising the budget x10'.",
          "Try Map view, API/MCP keys, Negotiation Court, Datasets & Time Machine!",
        ],
        showcase: true,
      })
    : say(7, ["demo-verify"], "Open the public proof page and check the record yourself.");
}

export type Box = { x: number; y: number; w: number; h: number };
export type Side = "right" | "left" | "bottom" | "top";
export type Landing = { side: Side; robot: Box; bubble: Box };

export const ROBOT = { w: 124, h: 152 };
export const BUBBLE = { w: 320, h: 150 };

const clamp = (v: number, max: number) => Math.round(Math.max(8, Math.min(v, max - 8)));
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Where the robot and its speech bubble go for a given button. `cost` says how much a box would cover that
 * matters (other buttons and fields); the cheapest side that stays clear of the target itself wins.
 */
export function landing(t: Box, view: { w: number; h: number }, cost: (box: Box) => number, bubbleH = BUBBLE.h): Landing {
  const options = (["right", "left", "bottom", "top"] as const).map((side) => {
    const beside = side === "right" || side === "left";
    const robot: Box = {
      ...ROBOT,
      x: clamp(side === "right" ? t.x + t.w + 8 : side === "left" ? t.x - ROBOT.w - 8 : t.x + t.w / 2 - ROBOT.w / 2, view.w - ROBOT.w),
      y: clamp(beside ? t.y + t.h / 2 - ROBOT.h * 0.62 : side === "bottom" ? t.y + t.h + 8 : t.y - ROBOT.h - 8, view.h - ROBOT.h),
    };
    // The bubble sits above the robot's head, or below its feet when there is no room, leaning away from the button.
    const x = clamp(side === "left" ? robot.x + robot.w - BUBBLE.w : robot.x, view.w - BUBBLE.w);
    const above = robot.y - bubbleH - 4;
    const below = robot.y + robot.h + 4;
    const goUp = side === "top" || (side !== "bottom" && above >= 8);
    const bubble: Box = { w: BUBBLE.w, h: bubbleH, x, y: clamp(goUp ? above : below, view.h - bubbleH) };
    const covers = overlaps(robot, t) || overlaps(bubble, t) ? 1000 : 0;
    return { side, robot, bubble, score: covers + cost(robot) * 2 + cost(bubble) };
  });
  const best = options.reduce((a, b) => (b.score < a.score ? b : a));
  return { side: best.side, robot: best.robot, bubble: best.bubble };
}

/* ---- The current journey: ask, watch the agents talk, order, check the proof ---- */

export type Journey = { phase: "idle" | "asking" | "ready" | "working" | "planned" | "placing"; talked: boolean; auto: boolean; tab: string; orders: number; seenProof?: boolean; done?: boolean };

export function journeyScene(p: Journey): Scene {
  const say = (step: number, id: string, targets: string[], text: string, more: Partial<Scene> = {}): Scene => ({ id: `journey:${id}`, targets, text, mood: "point", step, total: 4, stay: true, ...more });
  if (p.phase === "working" || (p.phase === "planned" && !p.talked))
    return say(1, "talk", [], "Watch the live talk. Your agent is bargaining with three sellers. Each seller has its own agent.", { mood: "cheer" });
  if (p.phase === "planned")
    return p.auto
      ? say(1, "auto", [], "A deal is ready. You chose autonomous, so I am placing the order now.", { mood: "cheer" })
      : say(1, "place", ["place-order"], "A deal is ready. Read it, then press Place the order.", { stay: false });
  if (p.phase === "placing") return say(1, "placing", [], "Placing your order and holding the money safely.");
  if (p.phase === "ready") return say(1, "mode", ["choose-mode"], "Choose how I work: Autonomous does it all, or Ask me first waits for your yes.");
  if (p.phase === "asking") return say(1, "answer", ["voice-type", "voice-mic"], "Answer my question. Say it, or type it here and press Send.");
  if (p.tab === "proof")
    return say(3, "proof", ["tab-agents"], "This is the proof. Every step holds the hash of the step before it, so nobody can change the past quietly. Now go back to My agents.", { mood: "cheer" });
  if (p.seenProof && p.tab === "agents")
    return p.done
      ? say(4, "done", [], "That is the whole journey. Press Continue to see why we are different once more.", { mood: "cheer", explore: true })
      : say(4, "problems", ["problems"], "Here you can solve real problems yourself: chase a late payment, check a seller, spot a scam, raise a dispute. Try one, then press Continue.", { explore: true });
  if (p.orders > 0 && p.tab === "orders")
    return say(2, "order", ["tab-proof"], "Your order is here, with the money held. You can replay the talk inside it. Next, open Proof record.");
  if (p.orders > 0 && p.tab !== "agents") return say(2, "orders", ["tab-orders"], "Open Orders to see your order.");
  if (p.tab !== "agents") return say(1, "home", ["tab-agents"], "Go to My agents to ask for something.");
  return say(1, "ask", ["voice-type", "voice-mic"], "Tell me what to buy. Say it with the mic, or type it here.", {
    lines: ['Try: "I need 100 laptops with 16 GB, budget 45 lakh".', "Press Send."],
  });
}

export function vendorScene(p: { verified: boolean; services: number; tab: string; orders: Order[] }): Scene {
  const say = (step: number, id: string, targets: string[], text: string, more: Partial<Scene> = {}): Scene => ({ id: `vendor:${id}`, targets, text, mood: "point", step, total: 4, stay: true, ...more });
  if (!p.verified) return say(1, "verify", ["verify-business"], "First, get verified. Fill in your business details here. Buyers only see verified sellers.", { mood: "wave" });
  if (p.services === 0)
    return p.tab !== "services"
      ? say(2, "services", ["vtab-services"], "Now add what you sell. Open My services.")
      : say(2, "form", ["service-form"], "Fill in your product, your price and your lowest price. Then set how your selling agent should bargain.", {
          lines: ['Name it like "Business laptop 16 GB".', "Category: Laptops and electronics."],
        });
  if (p.orders.some((o) => o.status === "PENDING")) return say(4, "answer", ["vtab-requests"], "A paid order is waiting for you. Open New requests and accept or reject it.");
  if (p.orders.some((o) => o.status === "ACCEPTED" || o.status === "SUBMITTED"))
    return say(4, "deliver", ["vtab-work"], "You have the order. Do the work and deliver it, and you are paid when the buyer approves.", { mood: "cheer" });
  return say(3, "wait", [], "Stay on this page. When a buyer's agent talks to your agent, you will see it live here.", { mood: "wave" });
}
