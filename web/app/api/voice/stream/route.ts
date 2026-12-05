import { NextResponse, type NextRequest } from "next/server";
import { guard, models, openaiHeaders, upstreamError } from "@/lib/voice-server";
import { cleanText } from "@/lib/agents";
import { sanitizeInterpretation } from "@/lib/voice-parse";
import { SYSTEM, schema } from "@/lib/voice-prompt";
import { ReplyExtractor } from "@/lib/voice-stream";

type Context = { agents?: { name: string; left: number; category: string }[]; pending?: Record<string, unknown> | null };

const enc = new TextEncoder();
const sse = (o: unknown) => enc.encode(`data: ${JSON.stringify(o)}\n\n`);

/**
 * Same job as /interpret, but the answer is sent as it is written: first the intent, then the reply word by word,
 * then the final checked result. The page starts speaking on the first words instead of waiting for all of it.
 */
export async function POST(req: NextRequest) {
  const g = await guard(req, "openai");
  if (g instanceof NextResponse) return g;
  let body: { text?: string; context?: Context };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "That request was not valid." }, { status: 400 });
  }
  const text = cleanText(body.text ?? "", 500);
  if (!text) return NextResponse.json({ error: "Nothing was said." }, { status: 400 });
  const agents = (body.context?.agents ?? []).slice(0, 12).map((a) => ({ name: cleanText(String(a.name), 30), left: Number(a.left) || 0, category: cleanText(String(a.category), 30) }));
  const context = `Existing agents: ${JSON.stringify(agents)}\nDraft in progress: ${JSON.stringify(body.context?.pending ?? null)}`;

  const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { ...openaiHeaders(), "content-type": "application/json" },
    signal: req.signal,
    body: JSON.stringify({
      model: models.chat,
      temperature: 0,
      max_tokens: 250,
      stream: true,
      response_format: { type: "json_schema", json_schema: schema },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: `${context}\n\nOwner said: """${text}"""` },
      ],
    }),
  }).catch(() => null);
  if (!upstream || !upstream.ok || !upstream.body) return upstreamError();

  const stream = new ReadableStream({
    async start(controller) {
      const ex = new ReplyExtractor();
      let full = "";
      let sentIntent = false;
      let pending = "";
      const reader = upstream.body!.getReader();
      const dec = new TextDecoder();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          pending += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = pending.indexOf("\n")) >= 0) {
            const line = pending.slice(0, nl).trim();
            pending = pending.slice(nl + 1);
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (payload === "[DONE]") continue;
            let piece = "";
            try {
              piece = (JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] }).choices?.[0]?.delta?.content ?? "";
            } catch {
              continue;
            }
            if (!piece) continue;
            full += piece;
            const delta = ex.push(piece);
            if (!sentIntent && ex.intent) {
              sentIntent = true;
              controller.enqueue(sse({ t: "intent", v: ex.intent }));
            }
            if (delta) controller.enqueue(sse({ t: "reply", v: delta }));
          }
        }
        let raw: Record<string, unknown> = {};
        try {
          raw = JSON.parse(full) as Record<string, unknown>;
        } catch {
          /* a cut-off answer falls back to a plain chat reply */
        }
        controller.enqueue(sse({ t: "done", v: sanitizeInterpretation(raw) }));
      } catch {
        controller.enqueue(sse({ t: "error" }));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}
