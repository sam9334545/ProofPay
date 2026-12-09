"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { useReducedMotion } from "@/lib/use-reduced-motion";

type Decision = "APPROVE" | "REVIEW" | "BLOCK";

const GATE_X = 280;
const AGENTS = { A: { x: 76, y: 200, label: "Agent A", sub: "5,000 mandate" }, B: { x: 76, y: 336, label: "Agent B", sub: "1,500 · from A" } };
const VENDORS = {
  CleanCo: { y: 104, kind: "data processing" },
  DataFix: { y: 220, kind: "data processing" },
  StreamFlix: { y: 336, kind: "entertainment" },
} as const;
const VENDOR_X = 452;

type VendorName = keyof typeof VENDORS;

/** The demo loop. Scenario taken from the PRD's attack and happy paths. */
const INTENTS: { agent: "A" | "B"; vendor: VendorName; amount: string; decision: Decision; reason: string }[] = [
  { agent: "A", vendor: "CleanCo", amount: "1,400", decision: "APPROVE", reason: "in budget · in category · vendor allowed" },
  { agent: "B", vendor: "StreamFlix", amount: "1,500", decision: "BLOCK", reason: "entertainment isn't in this mandate" },
  { agent: "A", vendor: "DataFix", amount: "600", decision: "REVIEW", reason: "first payment to this vendor — owner decides" },
  { agent: "B", vendor: "CleanCo", amount: "2,000", decision: "BLOCK", reason: "over Agent B's 1,500 limit" },
];

const COLOR: Record<Decision, string> = {
  APPROVE: "var(--verified)",
  REVIEW: "var(--review)",
  BLOCK: "var(--blocked)",
};

function routeOf(i: number) {
  const intent = INTENTS[i];
  const from = AGENTS[intent.agent];
  const y = VENDORS[intent.vendor].y;
  return { from, gate: { x: GATE_X, y }, to: { x: VENDOR_X, y } };
}

function Crop({ className }: { className: string }) {
  return <span aria-hidden="true" className={`absolute h-4 w-4 border-ink ${className}`} />;
}

export function GuardianTree() {
  const root = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = root.current;
    if (!el) return;

    const q = gsap.utils.selector(el);
    const packet = el.querySelector<SVGCircleElement>("[data-packet]");
    const ring = el.querySelector<SVGCircleElement>("[data-gate-ring]");
    const cross = el.querySelector<SVGGElement>("[data-cross]");
    if (!packet || !ring || !cross) return;
    const chip = q("[data-chip]")[0] as HTMLElement;
    const route = q("[data-route]")[0] as HTMLElement;
    const reason = q("[data-reason]")[0] as HTMLElement;

    const show = (i: number) => {
      const intent = INTENTS[i];
      chip.textContent = intent.decision;
      chip.dataset.decision = intent.decision;
      route.textContent = `Agent ${intent.agent} → ${intent.vendor} · ${intent.amount} DemoINR`;
      reason.textContent = intent.reason;
    };

    if (reducedMotion) {
      // One frozen, readable frame: the blocked attempt.
      const { gate } = routeOf(1);
      gsap.set(q('[data-path="1"]'), { opacity: 0.5, strokeDashoffset: 0 });
      gsap.set(ring, { attr: { cx: gate.x, cy: gate.y }, stroke: COLOR.BLOCK, opacity: 1 });
      gsap.set(cross, { x: gate.x, y: gate.y, opacity: 1 });
      show(1);
      return;
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ repeat: -1, defaults: { ease: "power2.inOut" } });

      INTENTS.forEach((intent, i) => {
        const { from, gate, to } = routeOf(i);
        const path = el.querySelector<SVGPathElement>(`[data-path="${i}"]`)!;
        const len = path.getTotalLength();
        const vendor = q(`[data-vendor="${intent.vendor}"]`)[0];
        const color = COLOR[intent.decision];

        tl.set(path, { strokeDasharray: len, strokeDashoffset: len, opacity: 0.55 })
          .set(packet, { attr: { cx: from.x, cy: from.y }, opacity: 0 })
          .set(ring, { attr: { cx: gate.x, cy: gate.y, r: 6 }, opacity: 0, stroke: "var(--ink)" })
          .set(cross, { x: gate.x, y: gate.y, opacity: 0 })
          // Draw up to the gate: the final segment is a straight line of length (to.x - gate.x).
          .to(path, { strokeDashoffset: to.x - gate.x, duration: 0.7 })
          .to(packet, { opacity: 1, duration: 0.15 }, "<")
          .to(packet, { attr: { cx: gate.x, cy: gate.y }, duration: 0.7 }, "<")
          // The Guardian rules.
          .to(ring, { opacity: 1, stroke: color, attr: { r: 14 }, duration: 0.35, ease: "back.out(2.5)" })
          .call(() => show(i));

        if (intent.decision === "BLOCK") {
          tl.to(packet, { attr: { cx: gate.x - 18 }, duration: 0.25, ease: "power3.out" })
            .to(cross, { opacity: 1, duration: 0.15 }, "<")
            .to(packet, { opacity: 0, duration: 0.3 }, ">0.2");
        } else {
          tl.to(path, { strokeDashoffset: 0, duration: 0.6 }, intent.decision === "REVIEW" ? ">0.6" : ">0.1")
            .to(packet, { attr: { cx: to.x, cy: to.y }, duration: 0.6 }, "<")
            .fromTo(vendor, { attr: { r: 7 } }, { attr: { r: 12 }, stroke: color, duration: 0.25, yoyo: true, repeat: 1 })
            .to(packet, { opacity: 0, duration: 0.2 }, "<0.2");
        }

        tl.to([path, ring, cross], { opacity: 0, duration: 0.4 }, "+=1.1");
      });
    }, el);

    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <div ref={root} className="relative border border-line bg-paper-raised/70 p-5 backdrop-blur-[2px] sm:p-7">
      <Crop className="-top-px -left-px border-t-2 border-l-2" />
      <Crop className="-top-px -right-px border-t-2 border-r-2" />
      <Crop className="-bottom-px -left-px border-b-2 border-l-2" />
      <Crop className="-right-px -bottom-px border-r-2 border-b-2" />

      <div className="flex items-center justify-between font-mono text-[0.7rem] text-ink-soft">
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-verified motion-safe:animate-[live-dot_1.6s_ease-in-out_infinite]" />
          Guardian · demo loop
        </span>
        <span>base-sepolia</span>
      </div>

      <p className="font-mono text-[0.65rem] text-ink-soft uppercase">Illustration · example agents and vendors</p>
      <svg viewBox="0 0 560 420" className="mt-3 h-[48vh] max-h-[460px] w-full" role="img" aria-label="Agents A and B send payment intents through the Guardian checkpoint to vendors. Each intent is approved, sent for review, or blocked.">
        {/* Guardian checkpoint */}
        <line x1={GATE_X} y1="44" x2={GATE_X} y2="392" stroke="var(--ink)" strokeOpacity="0.35" strokeDasharray="3 6" />
        <text x={GATE_X} y="30" textAnchor="middle" className="fill-ink font-mono text-[14px]">Guardian</text>

        {/* Delegation tree: authority only flows down */}
        <line x1="76" y1="74" x2="76" y2="186" stroke="var(--ink)" strokeOpacity="0.5" />
        <line x1="76" y1="214" x2="76" y2="322" stroke="var(--ink)" strokeOpacity="0.5" />

        {/* Intent routes */}
        {INTENTS.map((_, i) => {
          const { from, gate, to } = routeOf(i);
          return (
            <path
              key={i}
              data-path={i}
              d={`M ${from.x} ${from.y} C ${from.x + 120} ${from.y}, ${gate.x - 100} ${gate.y}, ${gate.x} ${gate.y} L ${to.x} ${to.y}`}
              fill="none"
              stroke="var(--ink)"
              strokeWidth="1.25"
              opacity="0"
            />
          );
        })}

        {/* Owner and agents */}
        <g>
          <circle cx="76" cy="60" r="14" fill="none" stroke="var(--ink)" strokeOpacity="0.25" className="motion-safe:animate-[node-breathe_4.5s_ease-in-out_infinite]" style={{ transformBox: "fill-box", transformOrigin: "center" }} />
          <rect x="68" y="52" width="16" height="16" fill="var(--ink)" />
          <text x="100" y="56" className="fill-ink text-[16px] font-semibold">Acme</text>
          <text x="100" y="72" className="fill-ink-soft font-mono text-[11.5px]">owner · signs mandates</text>
        </g>
        {Object.entries(AGENTS).map(([key, a], i) => (
          <g key={key}>
            <circle cx={a.x} cy={a.y} r="13" fill="none" stroke="var(--ink)" strokeOpacity="0.22" className="motion-safe:animate-[node-breathe_4.5s_ease-in-out_infinite]" style={{ transformBox: "fill-box", transformOrigin: "center", animationDelay: `${0.9 + i * 1.3}s` }} />
            <circle cx={a.x} cy={a.y} r="7" fill="var(--paper-raised)" stroke="var(--ink)" strokeWidth="1.5" />
            <text x={a.x + 22} y={a.y - 4} className="fill-ink text-[16px] font-semibold">{a.label}</text>
            <text x={a.x + 22} y={a.y + 12} className="fill-ink-soft font-mono text-[11.5px]">{a.sub}</text>
          </g>
        ))}

        {/* Vendors */}
        {(Object.keys(VENDORS) as VendorName[]).map((name) => (
          <g key={name}>
            <circle data-vendor={name} cx={VENDOR_X} cy={VENDORS[name].y} r="7" fill="var(--paper-raised)" stroke="var(--ink)" strokeWidth="1.5" />
            <text x={VENDOR_X + 16} y={VENDORS[name].y - 3} className="fill-ink text-[15px] font-semibold">{name}</text>
            <text x={VENDOR_X + 16} y={VENDORS[name].y + 12} className="fill-ink-soft font-mono text-[10.5px]">{VENDORS[name].kind}</text>
          </g>
        ))}

        <circle data-gate-ring cx={GATE_X} cy="104" r="6" fill="none" strokeWidth="2" opacity="0" />
        <g data-cross opacity="0" stroke="var(--blocked)" strokeWidth="2.5" strokeLinecap="round">
          <line x1="-5" y1="-5" x2="5" y2="5" />
          <line x1="5" y1="-5" x2="-5" y2="5" />
        </g>
        <circle data-packet cx="76" cy="200" r="4.5" fill="var(--ink)" opacity="0" />
      </svg>

      <div className="mt-2 border-t border-dashed border-line-strong pt-4 font-mono text-xs">
        <p className="flex items-center gap-3">
          <span
            data-chip
            data-decision="APPROVE"
            className="shrink-0 px-2 py-0.5 text-paper data-[decision=APPROVE]:bg-verified data-[decision=BLOCK]:bg-blocked data-[decision=REVIEW]:bg-review"
          >
            APPROVE
          </span>
          <span data-route className="truncate text-ink">Agent A → CleanCo · 1,400 DemoINR</span>
        </p>
        <p data-reason className="mt-2 text-ink-soft">in budget · in category · vendor allowed</p>
      </div>
    </div>
  );
}
