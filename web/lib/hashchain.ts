/**
 * The tamper-evident record, in a form that runs in the browser AND in Node.
 * Every event's hash covers the hash before it, so changing, removing, reordering
 * or inserting an event breaks the chain. The public verify page recomputes all of this
 * itself with Web Crypto, so nobody has to trust our server's word that a chain is fine.
 *
 * No imports on purpose: tests run this file directly.
 */

export const GENESIS = "GENESIS";

export type Payload = Record<string, string | number | boolean | null>;

export type ChainEvent = {
  seq: number;
  orderId: string;
  type: string;
  actor: string;
  at: number;
  payload: Payload;
  prevHash: string;
  hash: string;
};

/** Same JSON text for the same data (sorted keys), so a hash can be recomputed anywhere. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export const eventBody = (e: Pick<ChainEvent, "seq" | "orderId" | "type" | "actor" | "at" | "payload">) =>
  canonical({ seq: e.seq, orderId: e.orderId, type: e.type, actor: e.actor, at: e.at, payload: e.payload });

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type Expected = { headHash?: string | null; count?: number | null };

export type Check = {
  ok: boolean;
  checked: number;
  /** Index of the first event that does not check out (or the position where events are missing). */
  badIndex: number | null;
  reason: string | null;
  head: string | null;
};

/**
 * Recomputes every hash. `expected` is the head recorded when the order was last written:
 * with it, deleting the newest events (which leaves a perfectly valid shorter chain) is caught too.
 */
export async function verifyEvents(events: ChainEvent[], expected?: Expected): Promise<Check> {
  const fail = (badIndex: number, reason: string): Check => ({ ok: false, checked: badIndex, badIndex, reason, head: events.at(-1)?.hash ?? null });
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.orderId !== events[0].orderId) return fail(i, "This event belongs to a different order.");
    if (e.seq !== i + 1) return fail(i, "Event numbers skip or repeat, so an event is missing or moved.");
    if (e.prevHash !== (i === 0 ? GENESIS : events[i - 1].hash)) return fail(i, "The link to the previous event is broken.");
    if ((await sha256Hex(e.prevHash + eventBody(e))) !== e.hash) return fail(i, "This event's content does not match its hash, so it was changed.");
  }
  const head = events.at(-1)?.hash ?? null;
  if (expected?.count != null && expected.count !== events.length) {
    return { ok: false, checked: events.length, badIndex: events.length, reason: `Events were removed or added after the record was written (expected ${expected.count}, found ${events.length}).`, head };
  }
  if (expected?.headHash && expected.headHash !== head) {
    return { ok: false, checked: events.length, badIndex: Math.max(0, events.length - 1), reason: "The newest event is not the one that was recorded.", head };
  }
  return { ok: true, checked: events.length, badIndex: null, reason: null, head };
}
