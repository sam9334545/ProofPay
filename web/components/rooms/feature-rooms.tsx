import type { ReactNode } from "react";
import { d, Lines } from "@/components/dive/anim";

function Tile({ title, body, children, delay, className = "" }: { title: string; body: string; children: ReactNode; delay: number; className?: string }) {
  return (
    <article className={`rise flex flex-col justify-between gap-7 border border-line bg-paper-raised p-6 sm:p-7 ${className}`} style={d(delay)}>
      <div>
        <h3 className="text-lg font-semibold tracking-[-0.01em] text-ink">{title}</h3>
        <p className="mt-2 max-w-[44ch] text-sm leading-relaxed text-ink-soft">{body}</p>
      </div>
      <div>{children}</div>
    </article>
  );
}

function BudgetVisual() {
  return (
    <div className="font-mono text-[0.72rem]">
      <div className="flex justify-between text-ink-soft">
        <span>Agent B · mandate #11</span>
        <span>limit 1,500</span>
      </div>
      <div className="relative mt-3 h-9">
        <div className="absolute inset-y-0 left-0 w-[66%] border border-line bg-paper" />
        <div className="grow absolute inset-y-0 left-0 w-[61.6%] bg-ink" style={d(700)} />
        <div
          className="grow shake absolute inset-y-0 left-[61.6%] w-[34%] border border-blocked bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--blocked)_22%,transparent)_0_6px,transparent_6px_12px)]"
          style={d(1500)}
        />
        <div aria-hidden="true" className="absolute -top-2 -bottom-2 left-[66%] w-px bg-ink" />
      </div>
      <div className="mt-3 flex justify-between">
        <span className="text-ink">1,400 spent</span>
        <span className="rise text-blocked" style={d(2200)}>+2,000 attempted → rejected on-chain</span>
      </div>
    </div>
  );
}

function NarrowVisual() {
  return (
    <div className="font-mono text-[0.7rem]">
      <div className="rise border border-ink p-3" style={d(600)}>
        <p className="text-ink">Agent A · 5,000 · data, 48h</p>
        <div className="rise mt-3 border border-ink/60 p-3" style={d(900)}>
          <p className="text-ink">Agent B · 1,500 · CleanCo, 24h</p>
          <div className="rise mt-3 border border-dashed border-blocked/70 p-2.5 text-blocked" style={d(1200)}>
            Agent B → anyone · not allowed
          </div>
        </div>
      </div>
    </div>
  );
}

function CascadeVisual() {
  const nodes = [
    { id: "r", x: 120, y: 18, label: "A", cls: "" },
    { id: "b", x: 60, y: 72, label: "B", cls: "casc-cut" },
    { id: "c", x: 180, y: 72, label: "C", cls: "" },
    { id: "b1", x: 30, y: 126, label: "B1", cls: "casc-gone" },
    { id: "b2", x: 90, y: 126, label: "B2", cls: "casc-gone" },
  ];
  const edges: [string, string, boolean][] = [["r", "b", true], ["r", "c", false], ["b", "b1", true], ["b", "b2", true]];
  const at = (id: string) => nodes.find((n) => n.id === id)!;
  return (
    <svg viewBox="0 0 240 150" className="w-full max-w-[15rem]" role="img" aria-label="Revoking Agent B switches off B and its sub-agents B1 and B2; Agent C is unaffected.">
      {edges.map(([a, b, gone]) => (
        <line key={a + b} className={gone ? "casc-edge" : ""} x1={at(a).x} y1={at(a).y} x2={at(b).x} y2={at(b).y} stroke="var(--ink)" strokeOpacity="0.45" />
      ))}
      {nodes.map((n) => (
        <g key={n.id} className={n.cls}>
          <circle cx={n.x} cy={n.y} r="13" fill="var(--paper-raised)" stroke="var(--ink)" strokeWidth="1.5" />
          <text x={n.x} y={n.y + 4} textAnchor="middle" className="fill-ink font-mono text-[10px]">
            {n.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function SignedVisual() {
  return (
    <pre className="border border-line bg-paper px-4 py-3 font-mono text-[0.7rem] leading-[1.65] break-words whitespace-pre-wrap text-ink">
      <span className="text-ink-soft">{"// what the agent signs, per payment\n"}</span>
      {"domain: { name: "}
      <span className="text-verified">&quot;ProofPay&quot;</span>
      {", chainId: "}
      <span className="text-review">84532</span>
      {" }\n"}
      {"Intent: {\n  missionId, vendor, amount,\n  nonce, deadline\n}"}
    </pre>
  );
}

function AdviseVisual() {
  return (
    <ol className="space-y-2 font-mono text-[0.7rem]">
      <li className="rise border border-line bg-paper px-3 py-2 text-ink" style={d(600)}>
        &ldquo;Premium 4K bundle + data tips&rdquo;
      </li>
      <li className="rise flex justify-between border border-line px-3 py-2" style={d(900)}>
        <span className="text-ink-soft">AI scope match</span>
        <span className="text-ink">0.12 · advisory</span>
      </li>
      <li className="rise flex justify-between border border-line px-3 py-2" style={d(1200)}>
        <span className="text-ink-soft">Category</span>
        <span className="text-blocked">entertainment ✕</span>
      </li>
      <li className="rise w-fit bg-blocked px-2 py-0.5 text-paper" style={d(1500)}>BLOCK</li>
    </ol>
  );
}

function ChainVisual() {
  const events = ["created", "delegated", "blocked", "revoked", "settled"];
  const hashes = ["7f2c", "31c9", "a44d", "9e17", "e110"];
  return (
    <div className="font-mono text-[0.72rem]">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {events.map((e, i) => (
          <li key={e} className="rise relative border border-line bg-paper px-3 py-3" style={d(600 + i * 200)}>
            <p className="truncate text-ink">{e}</p>
            <p className="text-ink-soft">0x{hashes[i]}…</p>
            <span className="rise absolute top-2.5 right-3 text-verified" style={d(900 + i * 200)}>✓</span>
          </li>
        ))}
      </ol>
      <p className="rise mt-4 text-verified" style={d(1900)}>
        5 of 5 hashes match the on-chain anchors — nothing in this log was changed.
      </p>
    </div>
  );
}

const H = "font-display text-[clamp(2.2rem,4.4vw,4rem)] leading-[1] font-semibold tracking-[-0.04em] text-ink";

export function FeaturesRoomA() {
  return (
    <div>
      <Lines lines={["Rules an agent can’t", "talk its way around."]} className={H} />
      <div className="mt-12 grid gap-4 md:grid-cols-3">
        <Tile delay={350} className="md:col-span-2" title="Budgets that can’t be exceeded" body="Limits are enforced by the contract, not by a dashboard setting. An over-budget spend reverts even if every other check passes.">
          <BudgetVisual />
        </Tile>
        <Tile delay={500} title="Delegation only narrows" body="A child mandate can never be bigger, broader or longer-lived than its parent.">
          <NarrowVisual />
        </Tile>
      </div>
    </div>
  );
}

export function FeaturesRoomB() {
  return (
    <div>
      <Lines lines={["Cut a branch.", "Keep the rest."]} className={H} />
      <div className="mt-12 grid gap-4 md:grid-cols-3">
        <Tile delay={350} title="Revoke once, cut the whole branch" body="Every payment re-checks its ancestors, so revoking B stops B1 and B2 too. C carries on.">
          <CascadeVisual />
        </Tile>
        <Tile delay={500} title="Signed, not trusted" body="Owners sign mandates, agents sign intents, the Guardian signs decisions — all EIP-712, all replay-protected.">
          <SignedVisual />
        </Tile>
        <Tile delay={650} title="AI advises. Code decides." body="The scope check can make a decision stricter. It can never approve a payment a rule rejected.">
          <AdviseVisual />
        </Tile>
      </div>
    </div>
  );
}

export function FeaturesRoomC() {
  return (
    <div>
      <Lines lines={["A record you can replay."]} className={H} />
      <div className="mt-12">
        <Tile
          delay={350}
          title="Hash-chained, anchored on-chain"
          body="Each step is hashed and chained to the last, with milestones anchored on-chain. A hash proves nothing was altered — not that the work was good, which is why evidence and the owner’s release still matter."
        >
          <ChainVisual />
        </Tile>
      </div>
    </div>
  );
}
