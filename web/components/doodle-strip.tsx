const INK = "#111318";
const GREEN = "#0fa968";
const SOFT = "#565d69";
const line = { stroke: INK, strokeWidth: 4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const thin = { stroke: SOFT, strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const bob = (s: number, delay: number) => ({ animationDuration: `${s}s`, animationDelay: `${-delay}s` });

/** A short ground strip of loose doodles (shield, wallet, key, coins) that sits under the hero panel. */
export function DoodleStrip({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={className}>
      <svg viewBox="0 0 720 180" className="h-full w-full overflow-visible">
        <defs>
          <filter id="ink3" x="-5%" y="-10%" width="110%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="5" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="3" />
          </filter>
        </defs>
        <g filter="url(#ink3)" fill="none">
          <path d="M6 156c110-6 210 4 320-2s210 6 388-2" {...line} />
          <path d="M120 176l20-12M300 178l18-11M520 176l20-12" {...thin} />

          <g className="bot-float" style={bob(5.4, 0.6)}>
            <path d="M92 44l50 16c0 42-18 70-50 86c-32-16-50-44-50-86z" fill="#ffffff" {...line} />
            <path d="M92 58l36 12c-2 32-14 52-36 66" fill="#e3f4ec" stroke="none" />
            <path d="M74 96l14 14l28-32" {...line} stroke={GREEN} strokeWidth={7} />
          </g>

          <text x="170" y="52" fontFamily="'Bradley Hand','Segoe Print','Comic Sans MS',cursive" fontSize="26" fill={INK} stroke="none" transform="rotate(-3 170 52)">
            only what you allowed
          </text>
          <path d="M172 62c40 5 100 4 160-2" {...thin} />

          <g className="bot-float" style={bob(6.2, 2)}>
            <g transform="rotate(6 250 118)">
              <rect x="188" y="84" width="124" height="68" rx="14" fill="#ffffff" {...line} />
              <path d="M188 106h124" {...line} />
              <path d="M270 120h42v26h-42a13 13 0 0 1 0-26z" fill="#e3f4ec" {...line} />
              <circle cx="282" cy="133" r="4" fill={GREEN} stroke="none" />
            </g>
          </g>

          <g className="bot-float" style={bob(5.8, 1.1)}>
            <g transform="rotate(-10 410 130)">
              <circle cx="360" cy="132" r="20" fill="#ffffff" {...line} />
              <circle cx="360" cy="132" r="7" fill={GREEN} stroke="none" />
              <path d="M380 132h76M432 132v18M450 132v12" {...line} />
            </g>
          </g>

          <g>
            <ellipse cx="590" cy="146" rx="42" ry="10" fill="#ffffff" {...line} />
            <path d="M548 146v-18c0 6 20 10 42 10s42-4 42-10v18" fill="#ffffff" {...line} />
            <ellipse cx="590" cy="128" rx="42" ry="10" fill="#ffffff" {...line} />
            <path d="M548 128v-18c0 6 20 10 42 10s42-4 42-10v18" fill="#ffffff" {...line} />
            <ellipse cx="590" cy="110" rx="42" ry="10" fill="#e3f4ec" {...line} />
            <path d="M580 110h20" {...line} stroke={GREEN} />
          </g>

          <g {...line} strokeWidth={3.5}>
            <path className="bot-spark" d="M10 70h18M19 61v18" stroke={GREEN} />
            <path className="bot-spark" style={{ animationDelay: "1.3s" }} d="M500 60h14M507 53v14" />
            <path className="bot-spark" style={{ animationDelay: "0.6s" }} d="M680 90h14M687 83v14" stroke={GREEN} />
          </g>
        </g>
      </svg>
    </div>
  );
}
