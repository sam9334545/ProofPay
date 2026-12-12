import type { Judgment } from "@/lib/seller-agent";
import { models, openaiHeaders } from "@/lib/voice-server";

export type Situation = { id: string; ask: number; marketMiddle: number; quantity: number; deliveryDays: number; stock: string; workLoad: string };

/**
 * The AI half of a seller agent: how much of its negotiating room to keep today. The seller's lowest price is
 * never sent, and the answer can only move the price between that lowest price and the asking price.
 * With no key, or a slow or odd answer, this returns nothing and the seller's rules decide alone.
 */
export async function judgeSellers(list: Situation[]): Promise<Map<string, Judgment>> {
  const out = new Map<string, Judgment>();
  if (!process.env.OPENAI_API_KEY || !list.length) return out;
  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { ...openaiHeaders(), "content-type": "application/json" },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({
        model: models.chat,
        temperature: 0.4,
        max_tokens: 2500,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: 'You are the judgment of a seller\'s sales agent in India. For each seller decide "keep" from 0 (give the biggest discount) to 100 (do not move on price), thinking about stock, work load, order size, the asking price against the market middle price, and delivery time. Give "why": at most 10 words the seller could say to the buyer, with no numbers. Reply as JSON: {"sellers":[{"i":0,"keep":50,"why":"..."}]} with one entry per seller.' },
          { role: "user", content: JSON.stringify(list.map((s, i) => ({ i, askingPrice: s.ask, marketMiddlePrice: s.marketMiddle, piecesOrdered: s.quantity, deliveryDays: s.deliveryDays, stock: s.stock, workLoad: s.workLoad }))) },
        ],
      }),
    });
    if (!r.ok) return out;
    const data = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    const rows = (JSON.parse(data.choices?.[0]?.message?.content ?? "{}") as { sellers?: { i?: number; keep?: number; why?: string }[] }).sellers;
    for (const row of Array.isArray(rows) ? rows : []) {
      const s = list[Number(row.i)];
      const keep = Number(row.keep);
      if (!s || !Number.isFinite(keep)) continue;
      const why = String(row.why ?? "").replace(/[\d₹]+/g, "").replace(/\s+/g, " ").trim().slice(0, 90);
      out.set(s.id, { hold: Math.min(1, Math.max(0, keep / 100)), why });
    }
  } catch {
    /* rules decide alone */
  }
  return out;
}
