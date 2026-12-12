import { createHash } from "node:crypto";
import type { Category } from "@/lib/agents";

/**
 * GST helpers for India. Pure functions, no network.
 *
 * What this does: checks that a GSTIN is well formed and that its last (check) character matches, works out which state it
 * belongs to, splits a GST-inclusive amount into taxable value and tax (CGST+SGST inside one state, IGST across states),
 * and builds a printable invoice for a paid order.
 *
 * What this does NOT do: it does not look the GSTIN up on the GST portal, so "valid" means "well formed with a correct
 * check character", never "registered". It does not create an e-invoice (no IRN) and is not a tax document: the money is
 * simulated DemoINR, and every invoice says so.
 */

import { checkGstin, type GstinCheck } from "@/lib/gstin";

export { checkGstin, gstinCheckChar, gstinMessage, STATE_NAMES, type GstinCheck } from "@/lib/gstin";

/* ------------------------------------------------------------------ tax split */

export const GST_RATE_PCT = 18;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Indicative SAC (heading level) per category. A vendor should confirm the exact code with their accountant. */
export const SAC_BY_CATEGORY: Record<Category, { code: string; label: string }> = {
  DATA_PROCESSING: { code: "9983", label: "Other professional, technical and business services" },
  RESEARCH: { code: "9981", label: "Research and development services" },
  DESIGN: { code: "9983", label: "Other professional, technical and business services" },
  MARKETING: { code: "9983", label: "Other professional, technical and business services" },
  ENGINEERING: { code: "9983", label: "Other professional, technical and business services" },
  LANGUAGE: { code: "9983", label: "Other professional, technical and business services" },
  ENTERTAINMENT: { code: "9996", label: "Recreational, cultural and sporting services" },
  ELECTRONICS: { code: "8471", label: "Computers and laptops" },
  GENERAL: { code: "9983", label: "Other professional, technical and business services" },
};

export type TaxSplit = {
  /** The amount paid, which includes GST. */
  total: number;
  taxable: number;
  ratePct: number;
  /** "intra": same state, CGST + SGST. "inter": different states, IGST. "unknown": a GSTIN is missing or invalid. */
  kind: "intra" | "inter" | "unknown";
  cgst: number;
  sgst: number;
  igst: number;
  /** Total GST, always taxable-to-total difference. */
  gst: number;
};

/** Treats `total` as GST-inclusive and splits it. Rounds to paise; the pieces always add back to the total exactly. */
export function splitGst(total: number, supplierStateCode: string | null, recipientStateCode: string | null, ratePct = GST_RATE_PCT): TaxSplit {
  const taxable = r2(total / (1 + ratePct / 100));
  const gst = r2(total - taxable);
  const kind: TaxSplit["kind"] = !supplierStateCode || !recipientStateCode ? "unknown" : supplierStateCode === recipientStateCode ? "intra" : "inter";
  const cgst = kind === "intra" ? r2(gst / 2) : 0;
  const sgst = kind === "intra" ? r2(gst - cgst) : 0;
  const igst = kind === "inter" ? gst : 0;
  return { total, taxable, ratePct, kind, cgst, sgst, igst, gst };
}

/* -------------------------------------------------------------------- invoice */

export type InvoiceParty = { name: string; gstin: string; check: GstinCheck };

export type Invoice = {
  number: string;
  fiscalYear: string;
  issuedAt: number;
  orderId: string;
  description: string;
  sac: { code: string; label: string };
  supplier: InvoiceParty;
  recipient: InvoiceParty;
  tax: TaxSplit;
  /** "RELEASED" is a full payment; "SPLIT_SETTLED" is the vendor's share after Negotiation Court. */
  settlement: "RELEASED" | "SPLIT_SETTLED";
  autoReleased: boolean;
  proof: { headHash: string | null; eventCount: number | null; shareToken: string | null };
};

/** Indian fiscal year (April to March) of a time, in IST. "2026-27". */
export function fiscalYear(at: number): string {
  const ist = new Date(at + 5.5 * 3_600_000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String(start + 1).slice(2)}`;
}

/** Stable invoice number: PP/2026-27/ + 8 characters of the order id hash. Not a statutory sequence. */
export function invoiceNumber(orderId: string, at: number): string {
  return `PP/${fiscalYear(at)}/${createHash("sha256").update(orderId).digest("hex").slice(0, 8).toUpperCase()}`;
}

type OrderLike = {
  id: string;
  serviceTitle: string;
  category: Category;
  amount: number;
  status: string;
  closedAt?: number;
  autoReleased?: boolean;
  headHash?: string;
  eventCount?: number;
  shareToken?: string;
  dispute?: { vendorPayout?: number };
};
type AccountLike = { org: string; gst?: string };

/** Returns null when there is nothing to invoice yet (the order is not paid). */
export function buildInvoice(o: OrderLike, vendor: AccountLike | null, owner: AccountLike | null, vendorFallback: string, ownerFallback: string): Invoice | null {
  const settlement = o.status === "RELEASED" ? "RELEASED" : o.status === "SPLIT_SETTLED" ? "SPLIT_SETTLED" : null;
  if (!settlement) return null;
  const paid = settlement === "RELEASED" ? o.amount : (o.dispute?.vendorPayout ?? 0);
  if (!(paid > 0)) return null;
  const issuedAt = o.closedAt ?? Date.now();
  const sCheck = checkGstin(vendor?.gst);
  const rCheck = checkGstin(owner?.gst);
  return {
    number: invoiceNumber(o.id, issuedAt),
    fiscalYear: fiscalYear(issuedAt),
    issuedAt,
    orderId: o.id,
    description: o.serviceTitle,
    sac: SAC_BY_CATEGORY[o.category] ?? SAC_BY_CATEGORY.GENERAL,
    supplier: { name: vendor?.org || vendorFallback, gstin: sCheck.gstin, check: sCheck },
    recipient: { name: owner?.org || ownerFallback, gstin: rCheck.gstin, check: rCheck },
    tax: splitGst(paid, sCheck.valid ? sCheck.stateCode : null, rCheck.valid ? rCheck.stateCode : null),
    settlement,
    autoReleased: !!o.autoReleased,
    proof: { headHash: o.headHash ?? null, eventCount: o.eventCount ?? null, shareToken: o.shareToken ?? null },
  };
}

/* ----------------------------------------------------------------- HTML render */

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function partyHtml(label: string, p: InvoiceParty): string {
  const badge = !p.gstin
    ? `<span class="warn">GSTIN not provided</span>`
    : p.check.valid
      ? `<span class="ok">GSTIN format and check character valid${p.check.state ? " · " + esc(p.check.state) : ""}</span> <span class="muted">(not checked against the GST portal)</span>`
      : `<span class="warn">GSTIN unverified</span>`;
  return `<div class="party"><h3>${esc(label)}</h3><p class="name">${esc(p.name)}</p><p class="mono">${p.gstin ? esc(p.gstin) : "—"}</p><p>${badge}</p></div>`;
}

/** A complete, self-contained printable page. Every value that can come from a user is escaped. */
export function renderInvoiceHtml(inv: Invoice): string {
  const t = inv.tax;
  const rows: string[] = [`<tr><td>Taxable value</td><td class="r">${inr(t.taxable)}</td></tr>`];
  if (t.kind === "intra") {
    rows.push(`<tr><td>CGST @ ${t.ratePct / 2}%</td><td class="r">${inr(t.cgst)}</td></tr>`, `<tr><td>SGST @ ${t.ratePct / 2}%</td><td class="r">${inr(t.sgst)}</td></tr>`);
  } else if (t.kind === "inter") {
    rows.push(`<tr><td>IGST @ ${t.ratePct}%</td><td class="r">${inr(t.igst)}</td></tr>`);
  } else {
    rows.push(`<tr><td>GST @ ${t.ratePct}% <span class="muted">(CGST+SGST or IGST cannot be decided: a valid GSTIN is missing)</span></td><td class="r">${inr(t.gst)}</td></tr>`);
  }
  rows.push(`<tr class="total"><td>Total${inv.settlement === "SPLIT_SETTLED" ? " (vendor share after Negotiation Court)" : ""}</td><td class="r">${inr(t.total)}</td></tr>`);
  const verify = inv.proof.shareToken ? `<p class="mono">Public receipt: /verify/${esc(inv.proof.shareToken)}</p>` : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Invoice ${esc(inv.number)}</title>
<style>
  body{font:14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111318;margin:0;background:#f4f1ea}
  main{max-width:760px;margin:24px auto;background:#fff;border:2px solid #111318;padding:28px;position:relative}
  .sim{border:2px dashed #b3261e;color:#b3261e;padding:8px 12px;font-weight:600;margin-bottom:18px}
  h1{margin:0 0 4px;font-size:22px} h3{margin:0 0 4px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#555}
  .meta{display:flex;flex-wrap:wrap;gap:6px 28px;margin:6px 0 18px;color:#333}
  .parties{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-bottom:18px}
  .party p{margin:2px 0} .name{font-weight:600}
  table{width:100%;border-collapse:collapse;margin:10px 0} td,th{border-bottom:1px solid #ddd;padding:8px 6px;text-align:left}
  .r{text-align:right;font-variant-numeric:tabular-nums} .total td{font-weight:700;border-top:2px solid #111318;border-bottom:2px solid #111318}
  .mono{font-family:ui-monospace,Menlo,monospace;font-size:12px;word-break:break-all} .muted{color:#666;font-size:12px}
  .ok{color:#136f3d} .warn{color:#8a5a00} .note{font-size:12px;color:#444;border-top:1px solid #ddd;margin-top:16px;padding-top:12px}
  button{font:inherit;border:2px solid #111318;background:#111318;color:#fff;padding:8px 14px;cursor:pointer;margin-top:12px}
  @media print{body{background:#fff}main{border:0;margin:0}button{display:none}}
  @media(max-width:560px){.parties{grid-template-columns:1fr}main{margin:0;border-width:0 0 2px}}
</style></head><body><main>
<div class="sim">SIMULATED · DemoINR has no real value. This is a demo receipt, not a tax invoice or e-invoice.</div>
<h1>Tax invoice (illustrative)</h1>
<div class="meta"><span>Invoice no. <b class="mono">${esc(inv.number)}</b></span><span>Date <b>${esc(new Date(inv.issuedAt + 5.5 * 3_600_000).toISOString().slice(0, 10))}</b></span><span>Order <span class="mono">${esc(inv.orderId)}</span></span></div>
<div class="parties">${partyHtml("Supplier", inv.supplier)}${partyHtml("Recipient", inv.recipient)}</div>
<table><thead><tr><th>Description</th><th>SAC (indicative)</th></tr></thead><tbody><tr><td>${esc(inv.description)}</td><td class="mono">${esc(inv.sac.code)} <span class="muted">${esc(inv.sac.label)}</span></td></tr></tbody></table>
<table><tbody>${rows.join("")}</tbody></table>
<p class="muted">The amount paid is treated as GST-inclusive at ${t.ratePct}%. Place of supply is taken from the recipient's GSTIN state code when both GSTINs are valid.</p>
<p>${inv.autoReleased ? "Paid from escrow automatically: the owner's review time ended with no objection." : "Paid from escrow after the owner approved the delivery."}</p>
<div class="note"><b>Tamper-evident record.</b> This order's activity is hash-chained and can be verified independently.
<p class="mono">Chain head: ${esc(inv.proof.headHash ?? "n/a")} · events: ${esc(inv.proof.eventCount ?? "n/a")}</p>${verify}
<p class="muted">Indicative SAC and rate. Confirm with your accountant. GSTINs are checked for format and check character only, never against the GST portal.</p></div>
<button type="button" onclick="window.print()">Print or save as PDF</button>
</main></body></html>`;
}
