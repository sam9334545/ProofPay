import type { CSSProperties } from "react";
import { d, Lines } from "@/components/dive/anim";

const RECEIPT = [
  ["Payer", "Agent B · 0x4e…91"],
  ["Payee", "StreamFlix (entertainment)"],
  ["Amount", "1,500 DemoUSD"],
  ["Signature", "Valid"],
  ["Balance", "Sufficient"],
];

export function ProblemRoom() {
  return (
    <div className="grid gap-14 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:items-center lg:gap-24">
      <div>
        <Lines
          lines={["The payment went", "through. Nobody", "authorized it."]}
          className="font-display text-[clamp(2.4rem,5vw,4.5rem)] leading-[1] font-semibold tracking-[-0.04em] text-ink"
        />
        <p className="rise mt-8 max-w-[52ch] text-lg leading-relaxed text-ink-soft" style={d(450)}>
          An agent with a funded wallet and a valid key can pay anyone. A payment rail records that
          money moved — not whether the owner allowed it, whether it was in scope, or whether a
          sub-agent it hired should have had that power at all.
        </p>
      </div>

      <figure className="relative mx-auto w-full max-w-sm md:mx-0">
        <div
          className="rise relative border border-line bg-paper-raised px-6 pt-6 pb-8 font-mono text-sm shadow-[0_24px_48px_-24px_rgba(21,24,29,0.35)]"
          style={d(250)}
        >
          <p className="flex items-baseline justify-between border-b border-dashed border-line pb-4 text-ink">
            <span>Payment receipt</span>
            <span className="rise text-verified" style={d(1100)}>
              Succeeded
            </span>
          </p>
          <dl className="mt-4 space-y-2.5">
            {RECEIPT.map(([k, v], i) => (
              <div key={k} className="rise flex justify-between gap-4" style={d(550 + i * 110)}>
                <dt className="text-ink-soft">{k}</dt>
                <dd className="text-right text-ink">{v}</dd>
              </div>
            ))}
            <div className="rise flex justify-between gap-4 border-t border-dashed border-line pt-3" style={d(1150)}>
              <dt className="text-ink-soft">Authorized by</dt>
              <dd className="text-right text-blocked">—</dd>
            </div>
          </dl>
          <p
            className="stamp absolute -right-2 -bottom-5 border-2 border-blocked bg-paper px-3 py-1.5 font-display text-lg font-semibold tracking-[-0.03em] whitespace-nowrap text-blocked"
            style={d(1550)}
          >
            Who allowed this?
          </p>
        </div>
        <figcaption className="sr-only">
          A receipt for a 1,500 DemoUSD payment that succeeded with a valid signature, but with no record of
          who authorized it.
        </figcaption>
      </figure>
    </div>
  );
}

/** SailPoint / Dimensional Research survey, n=353, published 28 May 2025 — self-reported, not measured incident rates. */
const STATS = [
  { value: 82, label: "of organizations already use AI agents" },
  { value: 44, label: "have any policy for securing them" },
  { value: 80, label: "say an agent has taken an action nobody intended" },
];

export function StatsRoom() {
  return (
    <div>
      <Lines
        lines={["Agents are everywhere.", "Controls aren’t."]}
        className="font-display text-[clamp(2.4rem,5vw,4.5rem)] leading-[1] font-semibold tracking-[-0.04em] text-ink"
      />
      <div className="mt-14 grid gap-12 border-t border-line pt-12 sm:grid-cols-3">
        {STATS.map((s, i) => (
          <div key={s.label} className="rise" style={d(350 + i * 160)}>
            <p className="font-display text-[clamp(4rem,8vw,7rem)] leading-none font-semibold tracking-[-0.045em] text-authority">
              <span className="sr-only">{s.value}</span>
              <span aria-hidden="true" className="count" style={{ "--to": s.value, "--d": `${450 + i * 160}ms` } as CSSProperties} />%
            </p>
            <p className="mt-4 max-w-[24ch] text-base text-ink-soft">{s.label}</p>
          </div>
        ))}
      </div>
      <p className="rise mt-10 max-w-[70ch] text-xs leading-relaxed text-ink-soft" style={d(1000)}>
        SailPoint / Dimensional Research survey of 353 IT security professionals, May 2025. Self-reported
        perceptions, not measured incident rates.
      </p>
    </div>
  );
}
