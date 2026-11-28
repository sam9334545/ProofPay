import { NextResponse, type NextRequest } from "next/server";
import { guard, models, openaiHeaders, upstreamError } from "@/lib/voice-server";
import { CATEGORIES, cleanText, isCategory } from "@/lib/agents";
import type { Interpretation } from "@/lib/voice-parse";

const INTENTS = ["create_agent", "add_helper", "confirm", "cancel", "need_info", "chat"] as const;

const SYSTEM = `You turn one short spoken or typed request from a business owner into a JSON draft for ProofPay, a tool where owners create spending-limited AI agents.
Rules:
- "create_agent": the owner wants a new top-level agent. "add_helper": they want a helper (sub-agent) under an existing agent.
- "confirm" for yes / go ahead; "cancel" for no / stop; "need_info" when you must ask for the job or the budget; "chat" for anything else.
- Copy numbers exactly as spoken. "5k" is 5000. Never invent a budget; use null if none was said.
- task: a short description of the job (max 100 characters), or null.
- category must be one of: ${CATEGORIES.map((c) => c.id).join(", ")}, or null if unclear.
- parent_name like "Agent A" only if the owner named one, else null.
- ttl_hours: 1, 24 or 168 only if they said how long, else null.
- reply: one friendly sentence under 25 words. Never state money amounts in reply; the app says those itself.
- You never approve or move money.`;

const schema = {
  name: "voice_draft",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["intent", "task", "category", "budget", "parent_name", "ttl_hours", "reply"],
    properties: {
      intent: { type: "string", enum: INTENTS },
      task: { type: ["string", "null"] },
      category: { type: ["string", "null"], enum: [...CATEGORIES.map((c) => c.id), null] },
      budget: { type: ["number", "null"] },
      parent_name: { type: ["string", "null"] },
      ttl_hours: { type: ["integer", "null"] },
      reply: { type: "string" },
    },
  },
};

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

    // Never trust the shape: re-check every field before it reaches the app.
    const intent = INTENTS.find((i) => i === raw.intent) ?? "chat";
    const budget = typeof raw.budget === "number" && Number.isFinite(raw.budget) && raw.budget > 0 ? raw.budget : null;
    const ttl = typeof raw.ttl_hours === "number" ? raw.ttl_hours : null;
    const out: Interpretation = {
      intent,
      task: typeof raw.task === "string" && raw.task.trim() ? cleanText(raw.task, 120) : null,
      category: isCategory(raw.category) ? raw.category : null,
      budget,
      parentName: typeof raw.parent_name === "string" ? cleanText(raw.parent_name, 30) : null,
      ttlHours: ttl === 1 || ttl === 24 || ttl === 168 ? ttl : null,
      reply: cleanText(typeof raw.reply === "string" ? raw.reply : "", 200),
    };
    return NextResponse.json(out);
  } catch {
    return upstreamError();
  }
}
