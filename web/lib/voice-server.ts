import { NextResponse, type NextRequest } from "next/server";
import { readSession } from "@/lib/auth";
import { allow } from "@/lib/rate-limit";

/** Gate for every voice route: signed session, per-user and global budgets, key present. */
export async function guard(
  req: NextRequest,
  need: "openai" | "any" = "any"
): Promise<{ address: string } | NextResponse> {
  const session = await readSession(req);
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const address = session.address;
  if (!allow(`voice:${address}`, 40, 10 * 60_000) || !allow("voice:global", 600, 24 * 3_600_000)) {
    return NextResponse.json({ error: "Voice limit reached for now. Try again later." }, { status: 429 });
  }
  const ok = need === "openai" ? !!process.env.OPENAI_API_KEY : !!(process.env.OPENAI_API_KEY || process.env.GNANI_API_KEY);
  if (!ok) return NextResponse.json({ error: "no_key" }, { status: 503 });
  return { address };
}

export const openaiHeaders = () => ({ Authorization: `Bearer ${process.env.OPENAI_API_KEY}` });

export const models = {
  stt: process.env.OPENAI_STT_MODEL || "gpt-4o-mini-transcribe",
  chat: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
  tts: process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
};

export const upstreamError = () => NextResponse.json({ error: "The voice service had a problem. Try again." }, { status: 502 });

/** Gnani speech (Indian-language STT and TTS). Used first when its key is set; OpenAI is the fallback. */
export const gnani = {
  has: () => !!process.env.GNANI_API_KEY,
  headers: () => ({ "X-API-Key-ID": process.env.GNANI_API_KEY ?? "" }),
  stt: "https://api.vachana.ai/stt/v3",
  tts: "https://api.vachana.ai/api/v1/tts/inference",
  sttModel: process.env.GNANI_STT_MODEL || "prisma-v3.0",
  sttLanguages: process.env.GNANI_STT_LANGUAGES || "en-IN,hi-IN",
  ttsModel: process.env.GNANI_TTS_MODEL || "timbre-v2.5",
  ttsVoice: process.env.GNANI_TTS_VOICE || "Nalini",
};

// Gnani allows one active request per account, so calls take turns (and retry once if told to wait).
let turn: Promise<unknown> = Promise.resolve();
export function gnaniCall(run: () => Promise<Response>): Promise<Response> {
  const next = turn.then(async () => {
    const first = await run();
    if (first.status !== 429) return first;
    await new Promise((r) => setTimeout(r, 600));
    return run();
  });
  turn = next.catch(() => undefined);
  return next;
}
