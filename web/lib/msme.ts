/**
 * Interest a buyer owes a micro or small seller for paying late (MSMED Act 2006, section 16): three times the
 * RBI bank rate, compounded with monthly rests. Bank Rate 6.25% as announced on 4 December 2026. An estimate.
 */
export const RBI_BANK_RATE = 0.0625;

export function lateInterest(amount: number, daysLate: number, bankRate = RBI_BANK_RATE): number {
  if (!(amount > 0) || !(daysLate > 0)) return 0;
  const yearly = 3 * bankRate;
  const months = Math.floor(daysLate / 30);
  const rest = daysLate - months * 30;
  return Math.round(amount * Math.pow(1 + yearly / 12, months) * (1 + (yearly * rest) / 365) - amount);
}
