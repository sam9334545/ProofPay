import { createHash } from "node:crypto";
import { GENESIS, eventBody, type ChainEvent, type Check, type Expected, type Payload } from "./hashchain.ts";

/** Node-only twin of hashchain.ts that hashes synchronously. A test proves both give identical results. */

export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

export function makeChainEvent<A extends string>(prev: ChainEvent | undefined, orderId: string, type: string, actor: A, payload: Payload, at: number): ChainEvent & { actor: A } {
  const seq = (prev?.seq ?? 0) + 1;
  const prevHash = prev?.hash ?? GENESIS;
  const hash = sha256(prevHash + eventBody({ seq, orderId, type, actor, at, payload }));
  return { seq, orderId, type, actor, at, payload, prevHash, hash };
}

export function verifyEventsSync(events: ChainEvent[], expected?: Expected): Check {
  const fail = (badIndex: number, reason: string): Check => ({ ok: false, checked: badIndex, badIndex, reason, head: events.at(-1)?.hash ?? null });
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.orderId !== events[0].orderId) return fail(i, "This event belongs to a different order.");
    if (e.seq !== i + 1) return fail(i, "Event numbers skip or repeat, so an event is missing or moved.");
    if (e.prevHash !== (i === 0 ? GENESIS : events[i - 1].hash)) return fail(i, "The link to the previous event is broken.");
    if (sha256(e.prevHash + eventBody(e)) !== e.hash) return fail(i, "This event's content does not match its hash, so it was changed.");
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

/* ---- the global ledger: one chain across EVERY event, so a deleted event anywhere leaves a gap ---- */

export const LEDGER_GENESIS = "LEDGER_GENESIS";
export type LedgerHead = { seq: number; hash: string };
export type LedgerLinked = ChainEvent & { gseq?: number; gprev?: string; ghash?: string };

export const ledgerHash = (prevLedgerHash: string, eventHash: string) => sha256(prevLedgerHash + eventHash);

/** Links one more event onto the ledger and returns the new head. */
export function linkToLedger(e: LedgerLinked, head: LedgerHead | null): LedgerHead {
  const prev = head ?? { seq: 0, hash: LEDGER_GENESIS };
  e.gseq = prev.seq + 1;
  e.gprev = prev.hash;
  e.ghash = ledgerHash(prev.hash, e.hash);
  return { seq: e.gseq, hash: e.ghash };
}

/** Rebuilds the ledger from scratch in stored order. Used once to adopt events written before the ledger existed. */
export function rebuildLedger(events: LedgerLinked[]): LedgerHead {
  let head: LedgerHead | null = null;
  for (const e of events) head = linkToLedger(e, head);
  return head ?? { seq: 0, hash: LEDGER_GENESIS };
}

export type LedgerCheck = { ok: boolean; checked: number; badIndex: number | null; reason: string | null };

export function verifyLedger(events: LedgerLinked[], head: LedgerHead | null): LedgerCheck {
  let prev = LEDGER_GENESIS;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.gseq !== i + 1) return { ok: false, checked: i, badIndex: i, reason: "An event is missing or out of order in the global record." };
    if (e.gprev !== prev) return { ok: false, checked: i, badIndex: i, reason: "The global record link is broken here." };
    if (e.ghash !== ledgerHash(prev, e.hash)) return { ok: false, checked: i, badIndex: i, reason: "An event's hash does not fit the global record." };
    prev = e.ghash;
  }
  if (head && (head.seq !== events.length || head.hash !== prev)) {
    return { ok: false, checked: events.length, badIndex: events.length, reason: `The newest events do not match the recorded head (expected ${head.seq} events, found ${events.length}).` };
  }
  return { ok: true, checked: events.length, badIndex: null, reason: null };
}
