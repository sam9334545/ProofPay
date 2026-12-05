import { NextResponse, type NextRequest } from "next/server";
import { guard, models, openaiHeaders, upstreamError } from "@/lib/voice-server";
import { cleanText } from "@/lib/agents";
import { sanitizeInterpretation } from "@/lib/voice-parse";
import { SYSTEM, schema } from "@/lib/voice-prompt";

type Context = { agents?: { name: string; left: number; category: string }[]; pending?: Record<string, unknown> | null };

export async function POST(req: NextRequest) {
  const g = await guard(req, "openai");
  if (g instanceof NextResponse) return g;
  try {
    const body = (await req.json()) as { text?: string; context?: Context };
    const text = cleanText(body.text ?? "", 500);
    if (!text) return NextResponse.json({ error: "Nothing was said." }, { status: 400 });

    const agents = (body.context?.agents ?? []).slice(0, 12).map((a) => ({
      name: cleanText(String(a.name), 30),
      left: Number(a.left) || 0,
      category: cleanText(String(a.category), 30),
    }));
    const context = `Existing agents: ${JSON.stringify(agents)}\nDraft in progress: ${JSON.stringify(body.context?.pending ?? null)}`;

    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { ...openaiHeaders(), "content-type": "application/json" },
      body: JSON.stringify({
        model: models.chat,
        temperature: 0,
        max_tokens: 250,
        response_format: { type: "json_schema", json_schema: schema },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `${context}\n\nOwner said: """${text}"""` },
        ],
      }),
    });
    if (!r.ok) return upstreamError();
    const data = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = JSON.parse(data.choices?.[0]?.message?.content ?? "{}") as Record<string, unknown>;

    const out = sanitizeInterpretation(raw);
    return NextResponse.json(out);
  } catch {
    return upstreamError();
  }
}
