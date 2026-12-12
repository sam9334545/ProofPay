/** Reads a buying request such as "I need 100 laptops with 16 GB, budget 45 lakh". Pure, no storage, no AI. */
export type Wanted = { item?: "laptops"; quantity?: number; ram?: number; budget?: number };

const amount = (n: string, unit: string | undefined) => {
  const v = Number(n.replace(/,/g, ""));
  const u = (unit ?? "").toLowerCase();
  return v * (u.startsWith("cr") ? 10_000_000 : u.startsWith("la") ? 100_000 : u === "k" || u === "thousand" ? 1000 : 1);
};

/** `asked` is the one thing the Guardian just asked for, so a bare "100" can be understood. */
export function parseWanted(text: string, asked?: keyof Wanted): Wanted {
  const t = text.toLowerCase();
  const out: Wanted = {};
  if (/laptop|notebook computer|लैपटॉप/.test(t)) out.item = "laptops";
  const ram = t.match(/(\d{1,3})\s*(?:gb|g\.b\.|जीबी)/);
  if (ram) out.ram = Number(ram[1]);
  const qty = t.match(/(\d{1,5})\s*(?:units?\s+of\s+|pieces?\s+of\s+|new\s+)?(?:laptops?|notebook|लैपटॉप|pieces?|units?)/);
  if (qty) out.quantity = Number(qty[1]);
  const money = t.match(/(?:budget(?:\s+is|\s+of)?|under|within|upto|up to|₹|rs\.?|inr)\s*(?:is\s+)?(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lac|k|thousand)?/) ?? t.match(/([\d,]+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lac)\b/);
  if (money) out.budget = amount(money[1], money[2]);
  const bare = t.match(/^\D*?([\d,]+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lac|k|thousand)?\D*$/);
  if (bare && asked === "quantity" && !out.quantity) out.quantity = Number(bare[1].replace(/,/g, ""));
  if (bare && asked === "ram" && !out.ram) out.ram = Number(bare[1]);
  if (bare && asked === "budget" && !out.budget) out.budget = amount(bare[1], bare[2]);
  return out;
}

export const RAM_CHOICES = [8, 16, 32];
