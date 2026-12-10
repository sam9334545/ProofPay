"use client";

import { GuardianBot } from "@/components/guardian-bot";
import { DoodleStrip } from "@/components/doodle-strip";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { DiveLink } from "@/components/dive/dive-link";
import { GuardianTree } from "@/components/guardian-tree";
import { useReducedMotion } from "@/lib/use-reduced-motion";

gsap.registerPlugin(SplitText);

/** The real artifact (schema in docs/PROOFPAY_PRD_TRD.md §4.1), trimmed — not an SDK call that doesn't exist yet. */
function CapsuleCard() {
  const k = "text-authority";
  const s = "text-verified";
  const n = "text-review";
  return (
    <div className="border border-line bg-paper-raised shadow-[0_20px_40px_-28px_rgba(17,19,24,0.35)]">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5 font-mono text-[0.7rem] text-ink-soft">
        <span>mission-capsule.json</span>
        <span className="text-verified">signed · eip-712 ✓</span>
      </div>
      <pre className="overflow-x-auto px-4 py-4 font-mono text-[0.78rem] leading-[1.7] text-ink">
        {"{\n  "}
        <span className={k}>&quot;agent&quot;</span>
        {":    "}
        <span className={s}>&quot;Agent A #17&quot;</span>
        {",\n  "}
        <span className={k}>&quot;budget&quot;</span>
        {":   "}
        <span className={n}>5000</span>
        {",  "}
        <span className="text-ink-soft">{"// DemoINR"}</span>
        {"\n  "}
        <span className={k}>&quot;category&quot;</span>
        {": ["}
        <span className={s}>&quot;DATA_PROCESSING&quot;</span>
        {"],\n  "}
        <span className={k}>&quot;expires&quot;</span>
        {":  "}
        <span className={s}>&quot;48h&quot;</span>
        {",\n  "}
        <span className={k}>&quot;delegate&quot;</span>
        {": { "}
        <span className={k}>&quot;maxDepth&quot;</span>
        {": "}
        <span className={n}>1</span>
        {", "}
        <span className={k}>&quot;childCap&quot;</span>
        {": "}
        <span className={n}>1500</span>
        {" }\n}"}
      </pre>
    </div>
  );
}

export function HeroRoom() {
  const root = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion || !root.current) return;
    const ctx = gsap.context(() => {
      const split = SplitText.create("[data-hero-title]", { type: "lines", mask: "lines" });
      gsap
        .timeline({ defaults: { ease: "power4.out" } })
        .from(split.lines, { yPercent: 105, duration: 1.05, stagger: 0.1 }, 0.1)
        .from("[data-hero-fade]", { autoAlpha: 0, y: 16, duration: 0.8, stagger: 0.07 }, 0.55)
        .from("[data-hero-visual]", { autoAlpha: 0, scale: 0.82, y: 30, duration: 1.4, ease: "power3.out" }, 0.3);
    }, root);
    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <div
      ref={root}
      className="grid grid-cols-[minmax(0,1fr)] items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16"
    >
      <div className="min-w-0">
        <h1
          data-hero-title
          className="max-w-[16ch] font-display text-[clamp(2.75rem,5.6vw,5.4rem)] leading-[0.98] font-semibold tracking-[-0.045em] text-ink"
        >
          Your agents can spend. Only within what you allowed.
        </h1>
        <p data-hero-fade className="mt-7 max-w-[46ch] text-lg leading-relaxed text-ink-soft">
          You sign what an agent may do. ProofPay checks every payment against it, holds the money
          in escrow, and releases it only on evidence and your confirmation. Authorize, verify, pay
          on evidence.
        </p>
        <div data-hero-fade className="mt-9 flex flex-wrap items-center gap-3">
          <DiveLink
            to="how-it-works"
            className="bg-ink px-6 py-3.5 text-sm font-medium text-paper transition-colors hover:bg-authority focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Dive in
          </DiveLink>
          <DiveLink
            to="console"
            className="border border-line-strong bg-paper-raised px-6 py-3.5 text-sm font-medium text-ink transition-colors hover:border-ink"
          >
            How the Guardian decides
          </DiveLink>
        </div>
        <div data-hero-fade className="mt-9 max-w-md">
          <CapsuleCard />
        </div>
      </div>

      <div data-hero-visual className="relative min-w-0">
        <GuardianBot className="pointer-events-none absolute right-4 bottom-full z-10 -mb-3 hidden h-[17vh] min-h-[120px] xl:block" />
        <DoodleStrip className="pointer-events-none absolute top-full right-0 left-0 mt-3 hidden h-[15vh] max-h-[170px] [@media(min-height:900px)]:xl:block" />
        {/* Own wrapper so the slow CSS breath never fights the GSAP entrance on the parent. */}
        <div className="motion-safe:animate-[breathe_7s_ease-in-out_infinite]">
          <GuardianTree />
        </div>
      </div>
    </div>
  );
}
