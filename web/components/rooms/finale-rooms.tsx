import { d, Lines } from "@/components/dive/anim";
import { DiveLink } from "@/components/dive/dive-link";

const PARTS = [
  {
    without: "Without the chain",
    breaks:
      "The owner, the agent platform and the provider don’t trust each other’s databases. Whether a mandate is still valid, who holds the escrow, and what was authorized need one record none of them can quietly edit.",
  },
  {
    without: "Without signed identity",
    breaks:
      "A provider has no way to check who authorized an agent except asking the agent’s own platform. A signed mandate tied to the owner’s wallet can be verified by anyone, directly.",
  },
  {
    without: "Without AI",
    breaks:
      "There’s no autonomous agent to govern. The agents find vendors, delegate and evaluate the work. AI acts and advises — it never approves money.",
  },
];

export function WhyRoom() {
  return (
    <div className="bg-authority px-7 py-12 text-paper md:px-14 md:py-16">
      <Lines
        lines={["Take any piece away", "and it breaks."]}
        className="font-display text-[clamp(2.4rem,4.8vw,4.4rem)] leading-[1] font-semibold tracking-[-0.04em]"
      />
      <p className="rise mt-6 max-w-[56ch] text-lg leading-relaxed text-paper/70" style={d(350)}>
        ProofPay isn&rsquo;t a chatbot with a token attached. Each layer does a job the others can&rsquo;t.
      </p>
      <div className="mt-12 grid gap-px bg-paper/15 md:grid-cols-3">
        {PARTS.map((part, i) => (
          <div key={part.without} className="rise bg-authority py-7 md:px-8 md:first:pl-0 md:last:pr-0" style={d(500 + i * 170)}>
            <h3 className="font-display text-2xl font-semibold tracking-[-0.03em]">{part.without}</h3>
            <p className="mt-4 text-base leading-relaxed text-paper/70">{part.breaks}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

const QUESTIONS = [
  {
    q: "Can the AI approve its own payment?",
    a: "No. AI can push a decision toward review or block, never toward approve against a rule that failed. And on this testnet build, every payment that moves funds still needs the owner’s wallet confirmation.",
  },
  {
    q: "What happens to sub-agents when I revoke a mandate?",
    a: "They lose authority in the same block. Every payment re-checks its whole chain of ancestors on-chain, so revoking a parent switches off everything beneath it without touching each child.",
  },
  {
    q: "What actually goes on-chain?",
    a: "Hashes, numeric limits, status and escrow state. Your task description, acceptance criteria, deliverables and the Guardian’s reasoning stay off-chain. The hashes let anyone prove they weren’t changed.",
  },
  {
    q: "What if the Guardian service is down or bypassed?",
    a: "It fails closed — errors become review or block, never approve. Budget, scope, expiry and revocation are re-enforced by the contract itself, so a bypassed Guardian still can’t overspend.",
  },
  {
    q: "Can it undo a payment that already happened?",
    a: "No, and nothing honest can. Revocation and pause stop new actions and can freeze escrow that hasn’t been released — finalized transfers stay final.",
  },
  {
    q: "Is any of this real money?",
    a: "No. It runs on Base Sepolia with DemoUSD, a test token with no value. No real keys, funds or customer data are involved.",
  },
];

export function FaqRoom() {
  return (
    <div className="grid gap-12 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-20">
      <Lines
        lines={["Questions", "judges ask."]}
        className="font-display text-[clamp(2.4rem,4.8vw,4.4rem)] leading-[1] font-semibold tracking-[-0.04em] text-ink"
      />
      <div className="border-t border-line">
        {QUESTIONS.map(({ q, a }, i) => (
          <details key={q} className="rise group/faq border-b border-line" style={d(300 + i * 90)}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-[1.05rem] text-lg text-ink transition-colors hover:text-authority focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-authority [&::-webkit-details-marker]:hidden">
              {q}
              <span
                aria-hidden="true"
                className="relative h-4 w-4 shrink-0 before:absolute before:top-1/2 before:left-0 before:h-px before:w-full before:bg-current after:absolute after:top-0 after:left-1/2 after:h-full after:w-px after:bg-current after:transition-transform after:duration-300 group-open/faq:after:scale-y-0"
              />
            </summary>
            <p className="max-w-[62ch] pb-6 text-base leading-relaxed text-ink-soft">{a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}

/** Phrased exactly as far as the claim goes — see SKILL.md §7.5 on what we may and may not claim. */
const BUILT_ON = [
  "EIP-712 typed signatures",
  "ERC-8004 agent identity",
  "ERC-8183-shaped escrow",
  "Base Sepolia testnet",
  "OpenZeppelin contracts",
  "Foundry tests",
  "LangGraph agents",
  "Hash-chained audit log",
];

function MarqueeRow({ hidden }: { hidden: boolean }) {
  return (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center">
      {BUILT_ON.map((item) => (
        <li key={item} className="flex items-center gap-10 pr-10 font-display text-[clamp(1.25rem,2.2vw,1.9rem)] font-semibold tracking-[-0.03em] text-ink">
          {item}
          <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-verified" />
        </li>
      ))}
    </ul>
  );
}

export function EndRoom() {
  return (
    <div>
      <Lines
        lines={["Verify the agent.", "Verify the authority.", "Verify the work.", "Then pay."]}
        className="font-display text-[clamp(2.4rem,5.2vw,4.8rem)] leading-[1] font-semibold tracking-[-0.045em] text-ink"
      />
      <div className="rise mt-9" style={d(500)}>
        <DiveLink
          to="top"
          className="inline-flex bg-ink px-7 py-4 text-sm font-medium text-paper transition-colors hover:bg-authority focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Back to the surface
        </DiveLink>
      </div>

      <div className="rise group/marquee relative mt-12 overflow-hidden border-y border-line py-5" aria-label="Built on" style={d(700)}>
        <div className="flex w-max motion-safe:animate-[marquee_40s_linear_infinite] group-hover/marquee:[animation-play-state:paused]">
          <MarqueeRow hidden={false} />
          <MarqueeRow hidden />
        </div>
      </div>

      <div className="rise mt-6 flex flex-col justify-between gap-3 text-sm text-ink-soft sm:flex-row" style={d(850)}>
        <p className="font-mono text-xs">Testnet only. DemoUSD has no value. Nothing here moves real money.</p>
      </div>
    </div>
  );
}
