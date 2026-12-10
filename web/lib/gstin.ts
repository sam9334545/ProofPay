/**
 * GSTIN checks that are safe to run in the browser (no Node imports). See lib/gst.ts for what "valid" does and does not mean:
 * well formed with a correct check character, never "registered on the GST portal".
 */

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** GST state / UT codes (the first two digits of a GSTIN). */
export const STATE_NAMES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh",
  "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
  "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman & Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory", "99": "Centre Jurisdiction",
};

const FORMAT = /^(0[1-9]|[12][0-9]|3[0-8]|97|99)[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The check character for the first 14 characters of a GSTIN (the published base-36 weighted algorithm). */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const idx = CHARS.indexOf(first14[i]);
    if (idx < 0) return "?";
    const product = idx * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export type GstinCheck = {
  /** Well formed AND the check character matches. Still not proof the business is registered. */
  valid: boolean;
  formatOk: boolean;
  checksumOk: boolean;
  gstin: string;
  stateCode: string | null;
  state: string | null;
  /** The PAN inside the GSTIN (characters 3 to 12). */
  pan: string | null;
};

export function checkGstin(raw: string | undefined | null): GstinCheck {
  const gstin = (raw ?? "").trim().toUpperCase();
  const formatOk = FORMAT.test(gstin);
  const checksumOk = formatOk && gstinCheckChar(gstin.slice(0, 14)) === gstin[14];
  const stateCode = formatOk ? gstin.slice(0, 2) : null;
  return {
    valid: formatOk && checksumOk,
    formatOk,
    checksumOk,
    gstin,
    stateCode,
    state: stateCode ? (STATE_NAMES[stateCode] ?? null) : null,
    pan: formatOk ? gstin.slice(2, 12) : null,
  };
}

/** Short, human sentence for a GSTIN check, for forms. */
export function gstinMessage(c: GstinCheck): string {
  if (!c.gstin) return "";
  if (c.valid) return `Looks valid · ${c.state ?? "state code " + c.stateCode}. Not checked against the GST portal.`;
  if (!c.formatOk) return "This is not in GSTIN format (15 characters, like 27ABCDE1234F1Z5).";
  return "The format is right but the check character does not match, so invoices will mark it unverified.";
}
