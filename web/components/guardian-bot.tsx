"use client";

import { useEffect, useRef } from "react";

const INK = "#111318";
const GREEN = "#0fa968";

/**
 * ProofPay's mascot, drawn as loose line art that sits in the page background.
 * A turbulence filter wobbles every stroke so it reads as ink, not vector.
 * It floats, blinks, waves, and its pupils follow the pointer (.bot-* in globals.css).
 */
const WELCOME_POSITION =
  "bot-stage pointer-events-none fixed right-[2vw] bottom-0 -z-10 hidden h-[80vh] lg:block";

export function GuardianBot({ className = WELCOME_POSITION }: { className?: string }) {
  const pupils = useRef<SVGGElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const dx = (e.clientX / window.innerWidth - 0.5) * 2;
        const dy = (e.clientY / window.innerHeight - 0.5) * 2;
        pupils.current?.setAttribute("transform", `translate(${(dx * 11).toFixed(1)} ${(dy * 8).toFixed(1)})`);
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  const line = { stroke: INK, strokeWidth: 5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

  return (
    <div aria-hidden="true" className={className}>
      <svg viewBox="0 0 560 720" className="h-full w-auto overflow-visible">
        <defs>
          <filter id="ink" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="7" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="3" />
          </filter>
        </defs>

        <g filter="url(#ink)" fill="none">
          {/* ground: one loose stroke, a few hatches */}
          <path d="M60 668c90-8 170 4 250-2s150 6 200-2" {...line} strokeWidth={4} />
          <path d="M120 690l22-14M170 694l20-13M390 692l22-14M440 686l18-12" {...line} strokeWidth={3} stroke="#565d69" />

          {/* doodles */}
          <g {...line} strokeWidth={4}>
            <path className="bot-spark" d="M470 190h26M483 177v26" stroke={GREEN} />
            <path className="bot-spark" style={{ animationDelay: "1.1s" }} d="M70 140h20M80 130v20" />
            <path className="bot-spark" style={{ animationDelay: "2s" }} d="M500 420h18M509 411v18" />
            <path d="M70 520c-8-26 4-56 30-70" strokeDasharray="2 12" stroke="#565d69" />
          </g>

          {/* floating coin carrying the logo */}
          <g className="bot-coin">
            <circle cx="112" cy="300" r="46" fill="#ffffff" {...line} />
            <circle cx="112" cy="300" r="35" {...line} strokeWidth={2.5} strokeDasharray="3 7" stroke="#565d69" />
            <g transform="translate(65.5 259.5) scale(0.32)" fill={GREEN}>
              <path d="M76 52h32v152L76 204z" />
              <path fillRule="evenodd" d="M164 52a46 46 0 1 1 0 92a46 46 0 1 1 0-92zM164 78a20 20 0 1 0 0 40a20 20 0 1 0 0-40z" />
            </g>
          </g>

          <ellipse className="bot-shadow" cx="300" cy="664" rx="104" ry="12" fill={INK} opacity="0.1" stroke="none" />

          <g className="bot-float">
            {/* antenna */}
            <path d="M300 196c-4-24 6-44 0-62" {...line} />
            <circle className="bot-pulse" cx="300" cy="120" r="15" fill={GREEN} />
            <circle cx="300" cy="120" r="15" fill={GREEN} {...line} />

            {/* left arm + hand */}
            <path d="M226 470c-30 26-44 60-44 96" {...line} />
            <circle cx="180" cy="580" r="19" fill="#ffffff" {...line} />

            {/* right arm waves */}
            <g className="bot-wave">
              <path d="M376 470c34-10 60-40 66-84" {...line} />
              <circle cx="444" cy="368" r="19" fill="#ffffff" {...line} />
              <path d="M474 352c10-4 16-12 18-22M478 378c12 0 22-4 28-12" {...line} strokeWidth={3} stroke="#565d69" />
            </g>

            {/* feet */}
            <path d="M246 650c-26 0-34 12-30 18h66c4-10-8-18-36-18z" fill="#ffffff" {...line} />
            <path d="M354 650c26 0 34 12 30 18h-66c-4-10 8-18 36-18z" fill="#ffffff" {...line} />

            {/* body */}
            <path d="M212 476c-8 78 6 158 88 172c82-14 96-94 88-172c-10-52-166-52-176 0z" fill="#ffffff" {...line} />
            <path d="M360 500c10 40 6 90-12 124" {...line} strokeWidth={3} stroke="#565d69" />
            <path d="M352 520l-14 6M356 548l-14 6M354 576l-14 6" {...line} strokeWidth={3} stroke="#565d69" />
            <ellipse cx="296" cy="548" rx="52" ry="58" fill="#e3f4ec" stroke="none" />
            <circle cx="296" cy="548" r="28" {...line} stroke={GREEN} strokeWidth={8} />
            <path d="M283 549l10 10 19-22" {...line} stroke={GREEN} strokeWidth={7} />

            {/* head */}
            <path d="M192 332c-6-98 54-142 108-142s114 44 108 142c-6 66-52 92-108 92s-102-26-108-92z" fill="#ffffff" {...line} />
            <path d="M386 262c10 24 14 52 8 80M376 244c-3-6-6-10-10-14" {...line} strokeWidth={3} stroke="#565d69" />
            <circle cx="190" cy="334" r="17" fill={GREEN} {...line} />
            <circle cx="410" cy="334" r="17" fill={GREEN} {...line} />

            {/* eyes: whites blink, pupils follow */}
            <g className="bot-eyes">
              <circle cx="254" cy="318" r="34" fill="#ffffff" {...line} />
              <circle cx="346" cy="318" r="34" fill="#ffffff" {...line} />
              <g ref={pupils} style={{ transition: "transform 140ms ease-out" }}>
                <circle cx="254" cy="318" r="15" fill={INK} />
                <circle cx="346" cy="318" r="15" fill={INK} />
                <circle cx="259" cy="312" r="4.5" fill="#ffffff" />
                <circle cx="351" cy="312" r="4.5" fill="#ffffff" />
              </g>
            </g>
            <path d="M236 270c10-8 24-9 36-4M328 266c12-5 26-4 36 4" {...line} strokeWidth={4} />
            <path d="M268 374c20 18 44 18 64 0" {...line} />
            <circle cx="228" cy="368" r="11" fill={GREEN} opacity="0.22" stroke="none" />
            <circle cx="372" cy="368" r="11" fill={GREEN} opacity="0.22" stroke="none" />
          </g>
        </g>
      </svg>
    </div>
  );
}
