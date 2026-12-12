import type { Address } from "viem";
import type { Service } from "@/lib/market";
import type { Db } from "@/lib/market-store";
import { sha256 } from "@/lib/hashchain-sync";

/** How many labelled [DEMO] data-cleaning sellers the demo marketplace holds. */
export const DEMO_SELLERS = 100;

const NAMES = ["Sharma", "Patel", "Iyer", "Reddy", "Khan", "Gupta", "Nair", "Das", "Singh", "Joshi"];
const KINDS = ["Data Works", "Data Seva", "Info Services", "Records Desk", "Sheet Care"];
const CITIES = ["Jaipur", "Ahmedabad", "Pune", "Indore", "Kochi", "Lucknow", "Surat", "Nagpur", "Coimbatore", "Patna"];
const JOBS = ["Customer list cleaning", "Shop records data cleaning", "CSV data cleaning and de-duplication", "Contact sheet data clean-up"];

/**
 * Adds the demo sellers once. They are all marked [DEMO] and demo: true, have no track record, and differ only in
 * price, the lowest price their agent accepts, and delivery time. The same numbers come out every time.
 */
export function seedDemoMarket(db: Db, now: number): number {
  let added = 0;
  for (let i = 0; i < DEMO_SELLERS; i++) {
    const address = `0x${sha256(`proofpay-demo-seller-${i}`).replace(/^0x/, "").slice(0, 40)}` as Address;
    const id = `sv_demo_${i}`;
    const sample = { rating: Math.round((36 + ((i * 17) % 14))) / 10, jobs: 3 + ((i * 29) % 240) };
    const have = db.services.find((s) => s.id === id);
    if (have) {
      have.sample ??= sample;
      continue;
    }
    const city = CITIES[(i * 7 + Math.floor(i / 10)) % CITIES.length];
    const vendorName = `[DEMO] ${NAMES[i % NAMES.length]} ${KINDS[Math.floor(i / 10) % KINDS.length]}, ${city}`.slice(0, 60);
    const price = 600 + ((i * 137) % 39) * 50; // 600 to 2500
    const floorPrice = Math.round((price * (78 + ((i * 11) % 18))) / 100 / 10) * 10;
    const turnaroundHours = [6, 12, 24, 48, 72][(i * 3) % 5];
    db.accounts.push({ address, role: "vendor", org: vendorName, contact: "Demo seller", category: "DATA_PROCESSING", createdAt: now, demo: true });
    const svc: Service = {
      id,
      vendor: address,
      vendorName,
      title: `${JOBS[i % JOBS.length]} [DEMO]`,
      description: `DEMO seller in ${city}: cleans customer and shop data files (CSV), removes duplicates and fixes spacing.`,
      category: "DATA_PROCESSING",
      price,
      floorPrice,
      autoNegotiate: true,
      turnaroundHours,
      active: true,
      demo: true,
      sample,
      createdAt: now,
    };
    db.services.push(svc);
    added++;
  }
  return added;
}

/**
 * The demo sellers really clean the buyer's CSV: extra spaces, blank rows, duplicate rows and capital letters in
 * e-mail columns. Simple on purpose; it does not handle quoted commas.
 */
export function cleanCsv(raw: string): { text: string; before: number; after: number } {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { text: "", before: 0, after: 0 };
  const headers = lines[0].split(",").map((h) => h.trim());
  const email = headers.map((h) => /mail/i.test(h));
  const seen = new Set<string>();
  const rows: string[] = [];
  for (const line of lines.slice(1)) {
    const cols = line.split(",").map((c, i) => {
      const t = c.trim().replace(/\s+/g, " ");
      return email[i] ? t.toLowerCase() : t;
    });
    const key = cols.join("|").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(cols.join(","));
  }
  return { text: [headers.join(","), ...rows].join("\n") + "\n", before: lines.length - 1, after: rows.length };
}
