import { NextResponse, type NextRequest } from "next/server";
import { agentAuthed } from "@/lib/agent-api";
import { runWithDbAndAnchor } from "@/lib/agent-runner-helpers";
import { bad, readJson } from "@/lib/market-api";
import { answerNegotiation, startNegotiation } from "@/lib/market-ops";

export async function POST(req: NextRequest) {
  const auth = await agentAuthed(req);
  if (auth instanceof NextResponse) return auth;

  const body = await readJson(req, 4000);
  if (!body) return bad("Invalid request payload.");

  // If negotiationId + answers are supplied, answer vendor follow-up questions; otherwise start a shortlist negotiation.
  const out = await runWithDbAndAnchor(true, (db, now) => {
    if (typeof body.negotiationId === "string" && body.answers && typeof body.answers === "object") {
      return answerNegotiation(db, auth.session, body.negotiationId, body.answers, now);
    }
    return startNegotiation(
      db,
      auth.session,
      {
        agentId: auth.agentId,
        task: typeof body.task === "string" ? body.task : undefined,
        ceiling: body.ceiling !== undefined ? Number(body.ceiling) : undefined,
        maxRounds: body.maxRounds !== undefined ? Number(body.maxRounds) : undefined,
        minTrust: body.minTrust !== undefined ? Number(body.minTrust) : undefined,
      },
      now
    );
  });

  if (!out.ok) return bad(out.error, out.status);
  return NextResponse.json(out.data, { headers: { "cache-control": "no-store" } });
}
