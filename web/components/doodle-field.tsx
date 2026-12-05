const INK = "#111318";
const GREEN = "#0fa968";
const SOFT = "#565d69";

const line = { stroke: INK, strokeWidth: 4.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const thin = { stroke: SOFT, strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const float = (s: number, delay: number) => ({ animationDuration: `${s}s`, animationDelay: `${-delay}s` });

/** Loose line doodles that fill the page background between the sign-in card and the mascot. Same ink filter as the robot. */
export function DoodleField() {
  return (
    <div
      aria-hidden="true"
      className="bot-stage pointer-events-none fixed bottom-0 -z-10 hidden h-[80vh] 2xl:block"
      style={{ left: "calc(6vw + 450px)", right: "calc(2vw + 55vh)" }}
    >
      <svg viewBox="0 0 880 720" preserveAspectRatio="xMaxYMax meet" className="h-full w-full overflow-visible">
        <defs>
          <filter id="ink2" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="11" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="3" />
          </filter>
        </defs>

        <g filter="url(#ink2)" fill="none">
          {/* ground, continuing the robot's line */}
          <path d="M20 668c120-6 220 4 330-2s210 6 330-2s150 2 200 0" {...line} strokeWidth={4} />
          <path d="M120 692l22-14M260 694l20-13M470 692l22-14M610 688l18-12" {...thin} />

          {/* arrow back to the sign-in card, with a note */}
          <path d="M470 150c-110-38-230-30-330 40" {...line} strokeDasharray="2 12" />
          <path d="M162 170l-24 22l32 6" {...line} />
          <text x="248" y="84" fontFamily="'Bradley Hand','Segoe Print','Comic Sans MS',cursive" fontSize="30" fill={INK} stroke="none" transform="rotate(-4 248 84)">
            start here, no password
          </text>
          <path d="M246 100c40 6 90 4 140-2" {...thin} />

          {/* speech bubble from the robot */}
          <g className="bot-float" style={float(5.6, 0.8)}>
            <path d="M560 150c0-30 24-48 56-48h150c32 0 56 18 56 48v62c0 30-24 48-56 48h-96l-52 40l6-40h-8c-32 0-56-18-56-48z" fill="#ffffff" {...line} />
            <text x="590" y="170" fontFamily="'Bradley Hand','Segoe Print','Comic Sans MS',cursive" fontSize="30" fill={INK} stroke="none">Hi! Your wallet</text>
            <text x="590" y="212" fontFamily="'Bradley Hand','Segoe Print','Comic Sans MS',cursive" fontSize="30" fill={GREEN} stroke="none">is your login.</text>
          </g>

          {/* payment card, tilted */}
          <g className="bot-float" style={float(6.4, 2)}>
            <g transform="rotate(-12 160 330)">
              <rect x="70" y="270" width="180" height="116" rx="16" fill="#ffffff" {...line} />
              <rect x="70" y="298" width="180" height="22" fill={INK} stroke="none" />
              <rect x="92" y="344" width="34" height="26" rx="6" fill="#e3f4ec" stroke={GREEN} strokeWidth={4} />
              <path d="M150 362h70" {...thin} />
            </g>
          </g>

          {/* shield with a check */}
          <g className="bot-float" style={float(5.2, 1.2)}>
            <path d="M420 360l86 28c0 70-30 116-86 142c-56-26-86-72-86-142z" fill="#ffffff" {...line} />
            <path d="M420 380l62 20c-2 52-24 86-62 106" fill="#e3f4ec" stroke="none" />
            <path d="M392 440l22 22l42-48" {...line} stroke={GREEN} strokeWidth={9} />
          </g>

          {/* wallet */}
          <g className="bot-float" style={float(6, 3)}>
            <g transform="rotate(8 210 560)">
              <rect x="120" y="508" width="190" height="124" rx="18" fill="#ffffff" {...line} />
              <path d="M120 540h190" {...line} />
              <path d="M262 566h60v38h-60a19 19 0 0 1 0-38z" fill="#e3f4ec" {...line} />
              <circle cx="276" cy="585" r="6" fill={GREEN} stroke="none" />
            </g>
          </g>

          {/* key */}
          <g className="bot-float" style={float(5.8, 0.4)}>
            <g transform="rotate(-24 600 480)">
              <circle cx="540" cy="480" r="30" fill="#ffffff" {...line} />
              <circle cx="540" cy="480" r="10" fill={GREEN} stroke="none" />
              <path d="M570 480h118M648 480v28M676 480v20" {...line} />
            </g>
          </g>

          {/* coin stack on the ground */}
          <g>
            <ellipse cx="690" cy="650" rx="56" ry="14" fill="#ffffff" {...line} />
            <path d="M634 650v-24c0 8 26 14 56 14s56-6 56-14v24" fill="#ffffff" {...line} />
            <ellipse cx="690" cy="626" rx="56" ry="14" fill="#ffffff" {...line} />
            <path d="M634 626v-24c0 8 26 14 56 14s56-6 56-14v24" fill="#ffffff" {...line} />
            <ellipse cx="690" cy="602" rx="56" ry="14" fill="#e3f4ec" {...line} />
            <path d="M676 602h28" {...line} stroke={GREEN} />
          </g>

          {/* sprinkles */}
          <g {...line} strokeWidth={4}>
            <path className="bot-spark" d="M30 130h22M41 119v22" stroke={GREEN} />
            <path className="bot-spark" style={{ animationDelay: "1.4s" }} d="M520 60h18M529 51v18" />
            <path className="bot-spark" style={{ animationDelay: "0.7s" }} d="M370 280h16M378 272v16" stroke={GREEN} />
            <path className="bot-spark" style={{ animationDelay: "2.2s" }} d="M780 400h18M789 391v18" />
            <path d="M720 330c-14-30-8-62 14-84" strokeDasharray="2 12" stroke={SOFT} />
            <path d="M60 470c-8-26 4-54 28-66" strokeDasharray="2 12" stroke={SOFT} />
          </g>
        </g>
      </svg>
    </div>
  );
}
