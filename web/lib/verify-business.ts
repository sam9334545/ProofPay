import { checkGstin } from "@/lib/gstin";

/**
 * Seller verification. It checks that the details are well formed and agree with each other (the GSTIN carries the
 * PAN inside it). It does NOT confirm anything with a government portal, and the screen must say so.
 */
export const BUSINESS_TYPES = ["Proprietor", "Partnership", "LLP", "Private limited", "Other"] as const;

export type BusinessDetails = { legalName: string; type: string; pan: string; gstin: string; udyam: string; address: string; city: string; pin: string; mobile: string };
export type Verification = BusinessDetails & { at: number };

export function checkBusiness(raw: Partial<Record<keyof BusinessDetails, unknown>>): { ok: true; details: BusinessDetails } | { ok: false; error: string } {
  const text = (k: keyof BusinessDetails, max = 120) => (typeof raw[k] === "string" ? (raw[k] as string).trim().slice(0, max) : "");
  const d: BusinessDetails = {
    legalName: text("legalName", 80),
    type: text("type", 30),
    pan: text("pan", 10).toUpperCase(),
    gstin: text("gstin", 15).toUpperCase(),
    udyam: text("udyam", 19).toUpperCase(),
    address: text("address", 200),
    city: text("city", 40),
    pin: text("pin", 6),
    mobile: text("mobile", 10),
  };
  const fail = (error: string) => ({ ok: false as const, error });
  if (d.legalName.length < 3) return fail("Write the business name as on your papers.");
  if (!(BUSINESS_TYPES as readonly string[]).includes(d.type)) return fail("Pick the kind of business.");
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(d.pan)) return fail("PAN looks wrong. It is like ABCDE1234F.");
  if (!d.gstin && !d.udyam) return fail("Give your GSTIN, or your Udyam number if you are not registered for GST.");
  if (d.gstin) {
    const g = checkGstin(d.gstin);
    if (!g.valid) return fail("GSTIN looks wrong. Check all 15 characters.");
    if (g.pan !== d.pan) return fail("This GSTIN belongs to a different PAN.");
  }
  if (d.udyam && !/^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/.test(d.udyam)) return fail("Udyam number is like UDYAM-RJ-17-0012345.");
  if (d.address.length < 10) return fail("Write the full shop or office address.");
  if (d.city.length < 2) return fail("Write your city.");
  if (!/^[1-9][0-9]{5}$/.test(d.pin)) return fail("PIN code has 6 digits.");
  if (!/^[6-9][0-9]{9}$/.test(d.mobile)) return fail("Mobile number has 10 digits.");
  return { ok: true, details: d };
}
