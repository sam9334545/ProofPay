import { d, Lines } from "@/components/dive/anim";

type Decision = "APPROVE" | "REVIEW" | "BLOCK";

const CHIP: Record<Decision, string> = {
  APPROVE: "bg-verified",
  REVIEW: "bg-review",
  BLOCK: "bg-blocked",
};

const FEED: { time: string; route: string; amount: string; decision: Decision; reason: string }[] = [
  { time: "14:02:11", route: "Agent A → CleanCo", amount: "1,400", decision: "APPROVE", reason: "Within mandate #10" },
  { time: "14:03:47", route: "Agent B → StreamFlix", amount: "1,500", decision: "BLOCK", reason: "Category not allowed" },
  { time: "14:03:52", route: "Agent B → Agent D", amount: "—", decision: "BLOCK", reason: "B may not re-delegate" },
  { time: "14:04:30", route: "Agent C → DataFix", amount: "600", decision: "REVIEW", reason: "First payment to vendor" },
  { time: "14:05:02", route: "Agent B → CleanCo", amount: "2,000", decision: "BLOCK", reason: "Mandate revoked" },
];

const CHECKS: [string, boolean][] = [
  ["Agent identity", true],
  ["Owner signature", true],
  ["Every ancestor active", true],
  ["Budget available", true],
  ["Category allowed", false],
  ["Vendor allowed", false],
];

const LINEAGE = [
  { depth: 0, name: "Acme Analytics", meta: "owner", status: "" },
  { depth: 1, name: "Agent A · #10", meta: "1,400 / 5,000", status: "active" },
  { depth: 2, name: "Agent B · #11", meta: "0 / 1,500", status: "revoked" },
  { depth: 2, name: "Agent C · #12", meta: "0 / 800", status: "active" },
];

function Meter({ label, used, total, revoked, delay }: { label: string; used: number; total: number; revoked?: boolean; delay: number }) {
  return (
    <div>
      <div className="flex justify-between font-mono text-[0.7rem]">
        <span className={revoked ? "text-ink-soft line-through" : "text-ink"}>{label}</span>
        <span className="text-ink-soft">
          {used.toLocaleString("en-US")} / {total.toLocaleString("en-US")}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 bg-line">
        <div className={`grow h-full ${revoked ? "bg-line-strong" : "bg-ink"}`} style={{ width: `${Math.max(used / total, 0.002) * 100}%`, ...d(delay) }} />
      </div>
    </div>
  );
}

export function ConsoleRoom() {
  return (
    <div>
      <div className="max-w-3xl">
        <Lines
          lines={["Every decision,", "explained."]}
          className="font-display text-[clamp(2.4rem,4.6vw,4.2rem)] leading-[1] font-semibold tracking-[-0.04em] text-ink"
        />
        <p className="rise mt-5 max-w-[56ch] text-lg leading-relaxed text-ink-soft" style={d(300)}>
          This is what the owner sees: who authorized whom, what each agent tried, and why the Guardian said yes,
          not yet, or no.
        </p>
      </div>

      <div className="tilt mt-10 border border-line-strong bg-paper-raised text-left shadow-[0_50px_100px_-40px_rgba(17,19,24,0.45)]">
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
          <p className="text-sm font-semibold text-ink">
            Guardian <span className="font-normal text-ink-soft">· Acme Analytics · mission #10</span>
          </p>
          <span className="border border-line px-2 py-0.5 font-mono text-[0.65rem] text-ink-soft">ILLUSTRATION · example data, not your account</span>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_17rem]">
          <div className="border-b border-line p-5 md:border-r md:border-b-0">
            <p className="font-mono text-[0.65rem] text-ink-soft">Lineage</p>
            <ul className="mt-4 space-y-3">
              {LINEAGE.map((n, i) => (
                <li key={n.name} style={{ paddingLeft: `${n.depth * 14}px`, ...d(700 + i * 120) }} className="rise relative">
                  {n.depth > 0 && <span aria-hidden="true" className="absolute top-2 h-px w-2 bg-line-strong" style={{ left: `${n.depth * 14 - 10}px` }} />}
                  <p className={`text-[0.8rem] font-medium ${n.status === "revoked" ? "text-ink-soft line-through" : "text-ink"}`}>{n.name}</p>
                  <p className="font-mono text-[0.65rem] text-ink-soft">
                    {n.meta}
                    {n.status === "revoked" && <span className="ml-1.5 text-blocked">revoked</span>}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div className="border-b border-line md:border-b-0">
            <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_4.5rem] gap-3 border-b border-line px-5 py-2.5 font-mono text-[0.65rem] text-ink-soft sm:grid-cols-[4.5rem_minmax(0,1fr)_3.5rem_4.5rem]">
              <span className="hidden sm:block">Time</span>
              <span>Intent</span>
              <span className="text-right">Amount</span>
              <span className="text-right">Decision</span>
            </div>
            <ul>
              {FEED.map((row, i) => (
                <li
                  key={row.time}
                  style={d(600 + i * 150)}
                  className={`rise grid grid-cols-[minmax(0,1fr)_3.5rem_4.5rem] items-center gap-3 border-b border-line/70 px-5 py-3 font-mono text-[0.72rem] last:border-b-0 sm:grid-cols-[4.5rem_minmax(0,1fr)_3.5rem_4.5rem] ${i === 1 ? "bg-blocked/[0.04]" : ""}`}
                >
                  <span className="hidden text-ink-soft sm:block">{row.time}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-ink">{row.route}</span>
                    <span className="block truncate text-ink-soft">{row.reason}</span>
                  </span>
                  <span className="text-right text-ink">{row.amount}</span>
                  <span className="text-right">
                    <span className={`px-1.5 py-0.5 text-[0.6rem] text-paper ${CHIP[row.decision]}`}>{row.decision}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-5 md:col-span-2 md:border-t md:border-line xl:col-span-1 xl:border-t-0 xl:border-l">
            <p className="font-mono text-[0.65rem] text-ink-soft">dec_8f31 · 14:03:47</p>
            <p className="mt-2 text-sm leading-snug font-medium text-ink">Blocked: this agent may only buy data processing.</p>
            <ul className="mt-4 space-y-1.5 font-mono text-[0.7rem]">
              {CHECKS.map(([label, pass], i) => (
                <li key={label} className="rise flex justify-between" style={d(1000 + i * 110)}>
                  <span className="text-ink-soft">{label}</span>
                  <span className={pass ? "text-verified" : "text-blocked"}>{pass ? "pass" : "fail"}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5 space-y-3 border-t border-line pt-4">
              <Meter label="Agent A" used={1400} total={5000} delay={1500} />
              <Meter label="Agent B" used={0} total={1500} revoked delay={1600} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
