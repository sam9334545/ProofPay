import { NextResponse, type NextRequest } from "next/server";
import { verifyMessage, type Address } from "viem";
import { seedDemoMarket } from "@/lib/demo-market";
import { authed, bad, needAccount, readJson, run } from "@/lib/market-api";
import { actOnOrder, addAgent, createAccount, enrichOrderAsync, proposeOrder, saveService } from "@/lib/market-ops";
import { LOCKED } from "@/lib/market";
import { allowDb } from "@/lib/rate-limit";

/**
 * Guided 4-Minute Acme Demo Scenario API (strictly disabled unless DEMO_MODE=1).
 * Uses explicitly flagged DEMO test-wallet vendors with EIP-191 wallet signature proofs,
 * clearly synthetic CSV rows (user1@example.com), and real policy/escrow checks.
 */

const CLEANCO_ADDR = "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc" as Address;
const STREAMFLIX_ADDR = "0x90f79bf6eb2c4f870365e785982e1f101e93b906" as Address;
const DEMO_SETUP_MSG = "ProofPay DEMO vendor setup";
const isDemoEnabled = () => process.env.DEMO_MODE === "1";

const EXTRA_DEMO_CATALOG = [
  {
    address: "0x15d34aaf54267db7d7c367839aaf71a00a2c6a65" as Address,
    org: "[DEMO] BytePolish Labs",
    contact: "Demo Vendor 3",
    category: "DATA_PROCESSING" as const,
    title: "Automated Schema & CSV Deduplication [DEMO]",
    description: "DEMO service: competing automated data-cleaning, schema normalization and JSON/CSV deduplication.",
    price: 950,
    floorPrice: 750,
    turnaroundHours: 6,
    agentBacked: true,
  },
  {
    address: "0x23618e81e3f5cdf7f54c3d65f7bc0abf5b2e0aa8" as Address,
    org: "[DEMO] Apex Analytics Cloud",
    contact: "Demo Vendor 7",
    category: "DATA_PROCESSING" as const,
    title: "Enterprise Data Warehouse & CSV Cleanup [DEMO]",
    description: "DEMO service: high-cost enterprise cleanup used to showcase autonomous rejection when price exceeds per-tx cap.",
    price: 3500,
    floorPrice: 3200,
    turnaroundHours: 2,
    agentBacked: true,
  },
  {
    address: "0xa0ee7a142d267c1f36714e4a8f75612f20a79720" as Address,
    org: "[DEMO] VaultData Enterprise",
    contact: "Demo Vendor 8",
    category: "DATA_PROCESSING" as const,
    title: "Automated Bulk CSV Hygiene (Negotiable) [DEMO]",
    description: "DEMO service: lists at 1650 DemoINR with a 1100 hidden floor so agents can negotiate down under a 1200-1500 cap.",
    price: 1650,
    floorPrice: 1100,
    turnaroundHours: 4,
    agentBacked: true,
  },
  {
    address: "0x9965507d1a55bcc2695c58ba16fb37d819b0a4dc" as Address,
    org: "[DEMO] InkFlow Writers",
    contact: "Demo Vendor 4",
    category: "LANGUAGE" as const,
    title: "Executive Summary & Product Brief [DEMO]",
    description: "DEMO service: write concise summaries, articles, launch copy, Hindi translations and executive briefs.",
    price: 450,
    floorPrice: 350,
    turnaroundHours: 12,
    agentBacked: true,
  },
  {
    address: "0x976ea74026e726554db657fa54763abd0c3a0aa9" as Address,
    org: "[DEMO] SignalScope Research",
    contact: "Demo Vendor 5",
    category: "RESEARCH" as const,
    title: "Competitor & Pricing Research Report [DEMO]",
    description: "DEMO service: competitor benchmarks, pricing analysis and structured market research reports.",
    price: 600,
    floorPrice: 480,
    turnaroundHours: 24,
    agentBacked: true,
  },
  {
    address: "0x14dc79964da2c08b23698b3d3cc7ca32193d9955" as Address,
    org: "[DEMO] FrameCraft Studio",
    contact: "Demo Vendor 6",
    category: "DESIGN" as const,
    title: "Video Editing, Reels & UI Design [DEMO]",
    description: "DEMO service: short-form video edit, YouTube reel cuts, Figma UI review, thumbnail and logo design.",
    price: 700,
    floorPrice: 550,
    turnaroundHours: 24,
    agentBacked: false,
  },
] as const;

export async function GET(req: NextRequest) {
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  return NextResponse.json({
    enabled: isDemoEnabled(),
    cleanCoAddress: isDemoEnabled() ? CLEANCO_ADDR : null,
    streamFlixAddress: isDemoEnabled() ? STREAMFLIX_ADDR : null,
  });
}

export async function POST(req: NextRequest) {
  if (!isDemoEnabled()) {
    return bad("Guided demo mode is disabled by default. Set DEMO_MODE=1 to enable.", 403);
  }
  const s = await authed(req, "owner");
  if (s instanceof NextResponse) return s;
  if (!(await allowDb(`demo:${s.address}`, 30, 60 * 60_000))) return bad("Too many demo scenario runs. Wait a moment.", 429);

  const body = await readJson(req, 4000);
  if (!body || typeof body.step !== "string") return bad("Specify a demo scenario step.");

  const step = body.step;

  if (step === "market") {
    const out = await run(true, (db, now) => ({ added: seedDemoMarket(db, now) }));
    if (out instanceof NextResponse) return out;
    return NextResponse.json(out);
  }

  if (step === "setup") {
    const cleanSig = typeof body.cleanSignature === "string" ? body.cleanSignature : "";
    const streamSig = typeof body.streamSignature === "string" ? body.streamSignature : "";
    const sigsOk =
      /^0x[0-9a-fA-F]+$/.test(cleanSig) &&
      /^0x[0-9a-fA-F]+$/.test(streamSig) &&
      (await verifyMessage({ address: CLEANCO_ADDR, message: DEMO_SETUP_MSG, signature: cleanSig as `0x${string}` }).catch(() => false)) &&
      (await verifyMessage({ address: STREAMFLIX_ADDR, message: DEMO_SETUP_MSG, signature: streamSig as `0x${string}` }).catch(() => false));
    if (!sigsOk) {
      return bad("Demo vendor setup requires valid EIP-191 signatures from the configured DEMO test vendor wallets.", 403);
    }

    const out = await run(true, (db, now) => {
      const acc = needAccount(db, s);
      if (acc instanceof NextResponse) return acc;

      // Ensure explicitly flagged DEMO vendor accounts & services exist for the Acme scenario.
      const cleanSess = { address: CLEANCO_ADDR, role: "vendor" as const };
      if (!db.accounts.find((a) => a.address === CLEANCO_ADDR && a.role === "vendor")) {
        createAccount(db, cleanSess, { org: "[DEMO] CleanCo Data Services", contact: "Demo Vendor 1", category: "DATA_PROCESSING" }, now);
      }
      const cleanAcct = db.accounts.find((a) => a.address === CLEANCO_ADDR && a.role === "vendor")!;
      cleanAcct.demo = true;
      let cleanSvc = db.services.find((x) => x.vendor === CLEANCO_ADDR && x.demo && x.title.startsWith("Q3 Customer Dataset Cleaning"));
      if (cleanSvc && !cleanSvc.active) cleanSvc.active = true;
      if (!cleanSvc) {
        const sv = saveService(
          db,
          cleanAcct,
          {
            title: "Q3 Customer Dataset Cleaning [DEMO]",
            description: "DEMO service: deduplicate, normalize and validate synthetic sample CSV spreadsheets.",
            category: "DATA_PROCESSING",
            price: 1400,
            floorPrice: 1200,
            autoNegotiate: true,
            turnaroundHours: 24,
          },
          now
        );
        if (sv.ok) {
          sv.data.demo = true;
          cleanSvc = sv.data;
        }
      }

      // A small listing too, so a small job ("data cleaning for 1000 rupees") has something that fits.
      if (!db.services.find((x) => x.vendor === CLEANCO_ADDR && x.demo && x.title.startsWith("Quick CSV Tidy-up"))) {
        const quick = saveService(
          db,
          cleanAcct,
          {
            title: "Quick CSV Tidy-up [DEMO]",
            description: "DEMO service: fast clean-up of one small synthetic sample CSV file.",
            category: "DATA_PROCESSING",
            price: 800,
            turnaroundHours: 12,
          },
          now
        );
        if (quick.ok) quick.data.demo = true;
      }

      const streamSess = { address: STREAMFLIX_ADDR, role: "vendor" as const };
      if (!db.accounts.find((a) => a.address === STREAMFLIX_ADDR && a.role === "vendor")) {
        createAccount(db, streamSess, { org: "[DEMO] StreamFlix Entertainment", contact: "Demo Vendor 2", category: "ENTERTAINMENT" }, now);
      }
      const streamAcct = db.accounts.find((a) => a.address === STREAMFLIX_ADDR && a.role === "vendor")!;
      streamAcct.demo = true;
      let streamSvc = db.services.find((x) => x.vendor === STREAMFLIX_ADDR && x.demo && x.title.startsWith("4K Streaming Team Bundle"));
      if (streamSvc && !streamSvc.active) streamSvc.active = true;
      if (!streamSvc) {
        const sv = saveService(
          db,
          streamAcct,
          {
            title: "4K Streaming Team Bundle [DEMO]",
            description: "DEMO service: entertainment subscription used to demonstrate category blocking.",
            category: "ENTERTAINMENT",
            price: 1500,
            turnaroundHours: 1,
          },
          now
        );
        if (sv.ok) {
          sv.data.demo = true;
          streamSvc = sv.data;
        }
      }

      // Seed competing & multi-category [DEMO] marketplace listings (zero fake orders/history) for solo multi-agent demos.
      let extraServicesCount = 0;
      for (const spec of EXTRA_DEMO_CATALOG) {
        if (!db.accounts.find((a) => a.address === spec.address && a.role === "vendor")) {
          createAccount(db, { address: spec.address, role: "vendor" }, { org: spec.org, contact: spec.contact, category: spec.category }, now);
        }
        const acct = db.accounts.find((a) => a.address === spec.address && a.role === "vendor")!;
        acct.demo = true;
        let svc = db.services.find((x) => x.vendor === spec.address && x.demo && x.title === spec.title);
        if (svc && !svc.active) svc.active = true;
        if (!svc) {
          const sv = saveService(
            db,
            acct,
            {
              title: spec.title,
              description: spec.description,
              category: spec.category,
              price: spec.price,
              floorPrice: spec.floorPrice,
              autoNegotiate: true,
              agentBacked: spec.agentBacked,
              turnaroundHours: spec.turnaroundHours,
            },
            now
          );
          if (sv.ok) {
            sv.data.demo = true;
            svc = sv.data;
          }
        }
        if (svc) extraServicesCount++;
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
        demo: true,
        agentA,
        cleanService: cleanSvc,
        streamService: streamSvc,
        extraServicesCount,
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
          task: "[DEMO] 4K streaming bundle (prompt-injected attempt)",
          criteria: { format: "any", minChars: 0, notes: "" },
        },
        now
      );
      if (!r.ok) return r;
      r.data.demo = true;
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
          task: "[DEMO] Clean and deduplicate synthetic Q3 sample CSV",
          criteria: { format: "csv", minChars: 15, notes: "Return cleaned synthetic CSV with id,name,email" },
        },
        now
      );
      if (!r.ok) return r;
      r.data.demo = true;
      await enrichOrderAsync(db, s.address, r.data, now);
      return r;
    });
    if (!out.ok) return bad(out.error, out.status);
    return NextResponse.json({ order: out.data });
  }

  if (step === "vendor_deliver") {
    const orderId = String(body.orderId ?? "").trim();
    const vendorSig = typeof body.vendorSignature === "string" ? body.vendorSignature : "";
    if (!orderId) return bad("orderId is required.");

    const check = await run(false, (db) => {
      const o = db.orders.find((x) => x.id === orderId && x.owner === s.address);
      if (!o) return { status: 404 as const, error: "Order not found." };
      const svc = db.services.find((sv) => sv.id === o.serviceId);
      if (!o.demo || !svc?.demo || o.vendor.toLowerCase() !== CLEANCO_ADDR.toLowerCase()) {
        return { status: 403 as const, error: "Demo route cannot impersonate or deliver for non-demo vendors." };
      }
      if (o.status !== "PENDING" && o.status !== "ACCEPTED") {
        return { status: 409 as const, error: "Fund the order first so the vendor receives it in escrow." };
      }
      return { ok: true as const, vendor: o.vendor };
    });
    if ("error" in check) return bad(check.error ?? "Demo delivery failed.", check.status);

    const sigOk =
      /^0x[0-9a-fA-F]+$/.test(vendorSig) &&
      (await verifyMessage({
        address: CLEANCO_ADDR,
        message: `ProofPay DEMO vendor_deliver:${orderId}:${check.vendor}`,
        signature: vendorSig as `0x${string}`,
      }).catch(() => false));
    if (!sigOk) {
      return bad("Vendor delivery requires a valid EIP-191 signature from the DEMO vendor wallet.", 403);
    }

    const out = await run(true, (db, now) => {
      const o = db.orders.find((x) => x.id === orderId && x.owner === s.address);
      if (!o) return { ok: false as const, status: 404, error: "Order not found." };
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
          name: "cleaned_q3_demo.csv",
          text: "id,name,email\n1,Sample User 1,user1@example.com\n2,Sample User 2,user2@example.com\n",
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
