import { NextResponse, type NextRequest } from "next/server";
import { extractBearerToken, verifyAgentBearer, verifyVendorBearer } from "@/lib/agent-auth";
import type { Session } from "@/lib/auth";
import { withDb } from "@/lib/market-store";
import { allowDb } from "@/lib/rate-limit";

export type AgentAuthContext = { owner: string; agentId: string; session: Session };
export type VendorAgentAuthContext = { vendor: string; session: Session };

/** Authenticates an external buyer agent via `Authorization: Bearer pp_agt_...`. */
export async function agentAuthed(req: NextRequest): Promise<AgentAuthContext | NextResponse> {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Missing Authorization: Bearer <agent_api_key> header." }, { status: 401 });
  }
  const auth = await withDb((db, touch) => {
    const res = verifyAgentBearer(db, token, Date.now());
    if (res.ok) touch();
    return res;
  });
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  if (!(await allowDb(`agent_api:${auth.agentId}`, 180, 60_000))) {
    return NextResponse.json({ error: "Agent API rate limit exceeded. Slow down." }, { status: 429 });
  }
  return { owner: auth.owner, agentId: auth.agentId, session: auth.session };
}

/** Authenticates an external seller/vendor agent via `Authorization: Bearer pp_vnd_...`. */
export async function vendorAgentAuthed(req: NextRequest): Promise<VendorAgentAuthContext | NextResponse> {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Missing Authorization: Bearer <vendor_agent_api_key> header." }, { status: 401 });
  }
  const auth = await withDb((db, touch) => {
    const res = verifyVendorBearer(db, token, Date.now());
    if (res.ok) touch();
    return res;
  });
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  if (!(await allowDb(`vendor_api:${auth.vendor}`, 180, 60_000))) {
    return NextResponse.json({ error: "Seller agent API rate limit exceeded. Slow down." }, { status: 429 });
  }
  return { vendor: auth.vendor, session: auth.session };
}
