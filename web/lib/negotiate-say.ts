import type { Negotiation } from "@/lib/negotiate";
import { models, openaiHeaders } from "@/lib/voice-server";

/** Plain wording used when no AI key is set or the model is slow. Always available. */
export function plainLines(n: Negotiation): string[][] {
  return n.threads.map((t) =>
    t.rounds.map((r) => {
      if (r.from === "buyer") return `${n.agentName}: I can do ${r.price} DemoINR.`;
      return r.note === "Accepted." || r.note === "Approved by the vendor." ? `${t.vendorName}: Deal at ${r.price} DemoINR.` : `${t.vendorName}: How about ${r.price} DemoINR?`;
    })
  );
}

/**
 * Asks the model to write the rounds as short natural messages. It only changes the wording: the prices are fixed,
 * and any answer that does not keep the same shape and the same numbers is thrown away.
 */
export async function narrate(n: Negotiation, signal?: AbortSignal): Promise<string[][]> {
  const plain = plainLines(n);
  if (!process.env.OPENAI_API_KEY || n.threads.length === 0) return plain;
  // One flat list keeps the shape easy for the model to follow: line i is about message i, and only its own price.
  const flat = n.threads.flatMap((t, ti) => t.rounds.map((r, ri) => ({ ti, ri, who: r.from === "buyer" ? n.agentName : t.vendorName, price: r.price, accepted: r.note === "Accepted." || r.note === "Approved by the vendor." })));
  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { ...openaiHeaders(), "content-type": "application/json" },
      signal: signal ?? AbortSignal.timeout(6000),
      body: JSON.stringify({
        model: models.chat,
        temperature: 0.5,
        max_tokens: 900,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: 'You write one short, polite, natural sentence for each message in a price negotiation between a buyer\'s agent and vendors. Message i is spoken by "who" and offers or accepts exactly its "price" in DemoINR. Write the price once, exactly as given, and mention no other number. Never mention budgets, limits or floors. Reply as JSON: {"lines": ["...", ...]} with exactly one line per message, in order.' },
          { role: "user", content: JSON.stringify(flat.map((m, i) => ({ i, who: m.who, price: m.price, accepting: m.accepted }))) },
        ],
      }),
    });
    if (!r.ok) return plain;
    const data = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    const lines = (JSON.parse(data.choices?.[0]?.message?.content ?? "{}") as { lines?: unknown }).lines;
    if (!Array.isArray(lines) || lines.length !== flat.length) return plain;
    const out = plain.map((row) => [...row]);
    flat.forEach((m, i) => {
      const line = typeof lines[i] === "string" ? (lines[i] as string).trim() : "";
      const nums = (line.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => Number(x.replace(",", ".")));
      // Keep the model's words only when the price is in them and no other number is.
      const ok = line.length > 3 && line.length <= 160 && nums.length > 0 && nums.every((x) => x === m.price || x === Math.round(m.price));
      if (ok) out[m.ti][m.ri] = line;
    });
    return out;
  } catch {
    return plain;
  }
}
