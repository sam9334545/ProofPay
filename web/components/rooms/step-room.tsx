import { d, Lines } from "@/components/dive/anim";

export type Step = { id: string; word: string; text: string; tone?: "blocked" | "verified" };

/** The real lifecycle from docs/PROOFPAY_PRD_TRD.md §3 — a true sequence, so each stop is numbered. */
export const STEPS: Step[] = [
  { id: "how-it-works", word: "Sign.", text: "The owner signs a Mission Capsule — budget, category, vendors, expiry. Only its hash goes on-chain; the task stays private." },
  { id: "step-delegate", word: "Delegate.", text: "Agent A can hire Agent B, but only with a strictly smaller slice of its own authority. Never wider, never longer." },
  { id: "step-check", word: "Check.", text: "Before any payment, the Guardian checks the whole chain: identity, every ancestor’s status, budget, category, vendor." },
  { id: "step-block", word: "Block.", tone: "blocked", text: "Out of scope? Stopped, with the reason in plain English. The contract would reject it too, even if the Guardian were bypassed." },
  { id: "step-revoke", word: "Revoke.", text: "Revoke one mandate and everything beneath it goes inactive in the same block. No hunting down sub-agents." },
  { id: "step-settle", word: "Settle.", tone: "verified", text: "Escrow releases against delivered evidence — and only once the owner confirms it in their wallet." },
  { id: "step-replay", word: "Replay.", text: "Every step is hash-chained and anchored on-chain. Replay any payment later and prove nothing was changed." },
];

const TONE = { blocked: "text-blocked", verified: "text-verified" } as const;

export function StepRoom({ index }: { index: number }) {
  const step = STEPS[index];
  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:items-end lg:gap-20">
      <div>
        <p className="rise font-mono text-sm text-ink-soft">
          {String(index + 1).padStart(2, "0")} / {String(STEPS.length).padStart(2, "0")} · How it works
        </p>
        <Lines
          lines={[step.word]}
          className={`mt-5 font-display text-[clamp(4.5rem,13vw,12rem)] leading-[0.88] font-semibold tracking-[-0.055em] ${step.tone ? TONE[step.tone] : "text-ink"}`}
        />
      </div>
      <div className="pb-3">
        <p className="rise max-w-[40ch] text-lg leading-relaxed text-ink-soft" style={d(380)}>
          {step.text}
        </p>
        <ol className="rise mt-9 flex gap-1.5" aria-hidden="true" style={d(560)}>
          {STEPS.map((s, i) => (
            <li key={s.id} className={`h-1 flex-1 ${i <= index ? "bg-ink" : "bg-line-strong"}`} />
          ))}
        </ol>
      </div>
    </div>
  );
}
