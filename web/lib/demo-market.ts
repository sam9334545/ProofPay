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

/** 100 labelled [DEMO] laptop sellers. Prices are for one laptop; an order multiplies by the quantity. */
export function seedLaptopMarket(db: Db, now: number): number {
  let added = 0;
  const specs = [
    { ram: 8, base: 26000, disk: "256 GB" },
    { ram: 16, base: 39000, disk: "512 GB" },
    { ram: 32, base: 62000, disk: "1 TB" },
  ];
  for (let i = 0; i < 100; i++) {
    const id = `sv_laptop_${i}`;
    const rules = { stock: (["high", "normal", "low"] as const)[(i * 5) % 3], busy: (["free", "normal", "busy"] as const)[(i * 7) % 3], bulkFrom: i % 3 === 0 ? 0 : 50 };
    const old = db.services.find((s) => s.id === id);
    if (old) {
      old.agent ??= rules;
      continue;
    }
    const address = `0x${sha256(`proofpay-demo-laptops-${i}`).replace(/^0x/, "").slice(0, 40)}` as Address;
    const spec = specs[i % 4 === 0 ? 0 : i % 4 === 3 ? 2 : 1];
    const city = CITIES[(i * 3 + Math.floor(i / 10)) % CITIES.length];
    const vendorName = `[DEMO] ${NAMES[(i * 7) % NAMES.length]} ${["Computers", "Infotech", "Systems", "IT Mart", "Tech Traders"][Math.floor(i / 7) % 5]}, ${city}`.slice(0, 60);
    const price = spec.base + ((i * 613) % 29) * 500;
    db.accounts.push({ address, role: "vendor", org: vendorName, contact: "Demo seller", category: "ELECTRONICS", createdAt: now, demo: true });
    db.services.push({
      id,
      vendor: address,
      vendorName,
      title: `Business laptop ${spec.ram} GB / ${spec.disk} [DEMO]`,
      description: `DEMO seller in ${city}: business laptops with ${spec.ram} GB memory, sold per piece with a one year warranty.`,
      category: "ELECTRONICS",
      price,
      floorPrice: Math.round((price * (86 + ((i * 7) % 10))) / 100 / 100) * 100,
      autoNegotiate: true,
      agent: rules,
      turnaroundHours: [48, 72, 96, 120, 168][(i * 3) % 5],
      active: true,
      demo: true,
      sample: { rating: (36 + ((i * 11) % 14)) / 10, jobs: 5 + ((i * 41) % 300) },
      createdAt: now,
    });
    added++;
  }
  return added;
}
