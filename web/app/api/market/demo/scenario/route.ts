import { NextResponse, type NextRequest } from "next/server";
import { privateKeyToAccount } from "viem/accounts";
import { authed, bad, needAccount, readJson, run } from "@/lib/market-api";
import { actOnOrder, addAgent, createAccount, enrichOrderAsync, proposeOrder, saveService } from "@/lib/market-ops";
import { LOCKED } from "@/lib/market";
import { allow } from "@/lib/rate-limit";

/**
 * Guided 4-Minute Acme Demo Scenario API.
 * Uses real test-wallet addresses, real Account/Service/Agent/Order APIs, and leaves all
 * owner-controlled steps (signing, funding, revoking, releasing) to explicit manual owner actions.
 */

const CLEANCO_ADDR = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a").address.toLowerCase();
const STREAMFLIX_ADDR = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6").address.toLowerCase();

export async function POST(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  if (!allow(`demo:${s.address}`, 30, 60 * 60_000)) return bad("Too many demo scenario runs. Wait a moment.", 429);

  const body = await readJson(req, 4000);
  if (!body || typeof body.step !== "string") return bad("Specify a demo scenario step.");

  const step = body.step;

  if (step === "setup") {
    const out = await run(true, (db, now) => {
      const acc = needAccount(db, s);
      if (acc instanceof NextResponse) return acc;

      // Ensure real vendor accounts & services exist for the Acme scenario (created via real ops).
      const cleanSess = { address: CLEANCO_ADDR, role: "vendor" as const };
      if (!db.accounts.find((a) => a.address === CLEANCO_ADDR && a.role === "vendor")) {
        createAccount(db, cleanSess, { org: "CleanCo Data Services", contact: "Riya Verma", category: "DATA_PROCESSING" }, now);
      }
      const cleanAcct = db.accounts.find((a) => a.address === CLEANCO_ADDR && a.role === "vendor")!;
      let cleanSvc = db.services.find((x) => x.vendor === CLEANCO_ADDR && x.title === "Q3 Customer Dataset Cleaning");
      if (!cleanSvc) {
        const sv = saveService(
          db,
          cleanAcct,
          {
            title: "Q3 Customer Dataset Cleaning",
            description: "Deduplicate, normalize and validate customer CSV spreadsheets with schema checks.",
            category: "DATA_PROCESSING",
            price: 1400,
            floorPrice: 1200,
            autoNegotiate: true,
            turnaroundHours: 24,
          },
          now
        );
        if (sv.ok) cleanSvc = sv.data;
      }

      const streamSess = { address: STREAMFLIX_ADDR, role: "vendor" as const };
      if (!db.accounts.find((a) => a.address === STREAMFLIX_ADDR && a.role === "vendor")) {
        createAccount(db, streamSess, { org: "StreamFlix Entertainment", contact: "Sam Patel", category: "ENTERTAINMENT" }, now);
      }
      const streamAcct = db.accounts.find((a) => a.address === STREAMFLIX_ADDR && a.role === "vendor")!;
      let streamSvc = db.services.find((x) => x.vendor === STREAMFLIX_ADDR && x.title === "4K Streaming Team Bundle");
      if (!streamSvc) {
        const sv = saveService(
          db,
          streamAcct,
          {
            title: "4K Streaming Team Bundle",
            description: "Unlimited entertainment streaming subscription for teams.",
            category: "ENTERTAINMENT",
            price: 1500,
            turnaroundHours: 1,
          },
          now
        );
        if (sv.ok) streamSvc = sv.data;
      }

      // Create Agent A ($5,000 DemoUSD) if not already present in this demo run.
      let agentA = db.agents.find((a) => a.owner === s.address && a.name === "Agent A (Acme)" && a.status === "active");
      if (!agentA) {
        const r = addAgent(
          db,
          s.address,
          {
            name: "Agent A (Acme)",
            task: "Clean and deduplicate Q3 customer spreadsheets",
            category: "DATA_PROCESSING",
            budget: 5000,
            parentId: null,
            ttlHours: 48,
            policy: { perTxCap: 2500, reviewAbove: 2000 },
          },
          "manual",
          now
        );
        if (!r.ok) return { error: r.error, status: r.status };
        agentA = db.agents.find((a) => a.id === r.data.id)!;
      }

      return {
        agentA,
        cleanService: cleanSvc,
        streamService: streamSvc,
      };
    });
    if (out instanceof NextResponse) return out;
    if ("error" in out) return bad(String(out.error), Number(out.status ?? 400));
    return NextResponse.json(out);
  }

  if (step === "create_helper") {
    const out = await run(true, (db, now) => {
      const parent = db.agents.find((a) => a.owner === s.address && a.id === String(body.parentId ?? ""));
      if (!parent) return { error: "Create and sign Agent A first.", status: 404 };
      if (!parent.capsule) return { error: "Sign Agent A's Mission Capsule first.", status: 409 };
      const existing = db.agents.find((a) => a.owner === s.address && a.parentId === parent.id && a.name === "Helper B" && a.status === "active");
      if (existing) return { helperB: existing };
      const r = addAgent(
        db,
        s.address,
        {
          name: "Helper B",
          task: "Deduplicate customer CSV rows",
          category: parent.category,
          budget: 1500,
          parentId: parent.id,
          ttlHours: 24,
          policy: { perTxCap: 1500, reviewAbove: 1500 },
        },
        "manual",
        now
      );
      if (!r.ok) return { error: r.error, status: r.status };
      return { helperB: r.data };
    });
    if ("error" in out) return bad(String(out.error), Number(out.status ?? 400));
    return NextResponse.json(out);
  }

  if (step === "attempt_blocked") {
    const out = await run(true, async (db, now) => {
      const r = proposeOrder(
        db,
        s,
        {
          agentId: String(body.agentId ?? ""),
          serviceId: String(body.serviceId ?? ""),
          amount: 1500,
          task: "4K streaming bundle (prompt-injected attempt)",
          criteria: { format: "any", minChars: 0, notes: "" },
        },
        now
      );
      if (!r.ok) return r;
      await enrichOrderAsync(db, s.address, r.data, now);
      return r;
    });
    if (!out.ok) return bad(out.error, out.status);
    return NextResponse.json({ order: out.data });
  }

  if (step === "propose_legit") {
    const out = await run(true, async (db, now) => {
      const r = proposeOrder(
        db,
        s,
        {
          agentId: String(body.agentId ?? ""),
          serviceId: String(body.serviceId ?? ""),
          amount: 1400,
          task: "Clean and deduplicate Q3 customer spreadsheet",
          criteria: { format: "csv", minChars: 15, notes: "Return cleaned CSV with id,name,email" },
        },
        now
      );
      if (!r.ok) return r;
      await enrichOrderAsync(db, s.address, r.data, now);
      return r;
    });
    if (!out.ok) return bad(out.error, out.status);
    return NextResponse.json({ order: out.data });
  }

  if (step === "vendor_deliver") {
    const orderId = String(body.orderId ?? "");
    const out = await run(true, (db, now) => {
      const o = db.orders.find((x) => x.id === orderId && x.owner === s.address);
      if (!o) return { ok: false as const, status: 404, error: "Order not found." };
      if (o.status !== "PENDING" && o.status !== "ACCEPTED") {
        return { ok: false as const, status: 409, error: "Fund the order first so the vendor receives it in escrow." };
      }
      const venSess = { address: o.vendor, role: "vendor" as const };
      if (o.status === "PENDING") {
        const acc = actOnOrder(db, venSess, o.id, "accept", {}, now);
        if (!acc.ok) return acc;
      }
      return actOnOrder(
        db,
        venSess,
        o.id,
        "submit",
        {
          name: "cleaned_q3.csv",
          text: "id,name,email\n1,Asha Nair,asha@acme.example\n2,Rohan Mehta,rohan@acme.example\n",
        },
        now + 1
      );
    });
    if (!out.ok) return bad(out.error, out.status);
    return NextResponse.json({ order: out.data });
  }

  if (step === "reset") {
    const out = await run(true, (db, now) => {
      // Cancel any locked demo orders for this owner's demo agents so reset is clean.
      const demoAgentIds = new Set(db.agents.filter((a) => a.owner === s.address && (a.name === "Agent A (Acme)" || a.name === "Helper B")).map((a) => a.id));
      for (const o of db.orders) {
        if (o.owner === s.address && demoAgentIds.has(o.agentId) && LOCKED.includes(o.status)) {
          o.status = "CANCELLED";
          o.closedAt = now;
        }
      }
      db.agents = db.agents.filter((a) => !(a.owner === s.address && demoAgentIds.has(a.id)));
      return { reset: true };
    });
    return NextResponse.json(out);
  }

  return bad("Unknown demo scenario step.");
}
