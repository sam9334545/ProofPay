import { NextResponse, type NextRequest } from "next/server";
import { readSession, type Role, type Session } from "@/lib/auth";
import { withDb, type Db } from "@/lib/market-store";
import { advance, ensureLedger, getAccount, purgeMock, type Res } from "@/lib/market-ops";
import { allowDb } from "@/lib/rate-limit";
import type { Account, Order } from "@/lib/market";

/** Shared guard for every marketplace route: signed-in, right role, not flooding. */
export async function authed(req: NextRequest, role?: Role): Promise<Session | NextResponse> {
  const session = await readSession(req);
  if (!session) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  if (role && session.role !== role) return NextResponse.json({ error: `This page is for ${role}s.` }, { status: 403 });
  if (!(await allowDb(`mkt:${session.address}:${session.role}`, 240, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Slow down for a moment." }, { status: 429 });
  }
  return session;
}

export async function readJson(req: NextRequest, maxChars = 450_000): Promise<Record<string, unknown> | null> {
  try {
    const text = await req.text();
    if (text.length > maxChars) return null;
    const value = JSON.parse(text || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Runs fn against the store after applying time-based rules. Pass write=true when fn changes data. */
export function run<T>(write: boolean, fn: (db: Db, now: number) => T): Promise<T> {
  return withDb((db, touch) => {
    const now = Date.now();
    if (process.env.DEMO_MODE !== "1" && purgeMock(db, now)) touch();
    if (ensureLedger(db)) touch();
    if (advance(db, now)) touch();
    const out = fn(db, now);
    if (write) touch();
    return out;
  });
}

export function reply<T>(res: Res<T>, map: (d: T) => unknown = (d) => d) {
  return res.ok ? NextResponse.json(map(res.data)) : NextResponse.json({ error: res.error }, { status: res.status });
}

export const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Requires an account for this role; returns it or an error response. */
export function needAccount(db: Db, s: Session): Account | NextResponse {
  return getAccount(db, s) ?? bad("Create your account first.", 403);
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** Vendors see the buyer's business name and a short address, never the full owner record. */
export const forRole = (o: Order, role: Role): Order => (role === "vendor" ? { ...o, owner: short(o.owner) } : o);
