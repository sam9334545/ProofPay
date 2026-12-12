"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n";
import { BUBBLE, ROBOT, guideMode, landing, type Box, type Landing, type Mode, type Mood, type Scene, type Side } from "@/lib/guide";

const INK = "#111318";
const GREEN = "#0fa968";
const RED = "#c8372d";
const line = { stroke: INK, strokeWidth: 4, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/* "ask" on a first visit, then "on" or "off" for this visit. Later visits stay off until called. */
const MODE = "pp_guide";
const SEEN = "pp_guide_seen";
const VOICE = "pp_guide_voice_done";
const SHOP = "pp_guide_shop_done";
const EXPLORED = "pp_guide_explored_";
const TOLD = "pp_guide_told";
const PAGES = ["landing", "welcome", "dashboard"] as const;
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
const safely = <T,>(f: () => T, fallback: T) => {
  try {
    return f();
  } catch {
    return fallback; // private mode
  }
};
const readMode = (autoAsk = false): Mode =>
  safely(() => {
    const sess = sessionStorage.getItem(MODE);
    return guideMode(sess, autoAsk ? false : !!localStorage.getItem(SEEN));
  }, "off");
const setMode = (mode: Mode) => {
  safely(() => {
    sessionStorage.setItem(MODE, mode);
    localStorage.setItem(SEEN, "1");
    if (mode === "ask") {
      sessionStorage.removeItem(VOICE);
      sessionStorage.removeItem(SHOP);
      PAGES.forEach((p) => sessionStorage.removeItem(EXPLORED + p));
      sessionStorage.removeItem(TOLD);
    }
  }, undefined);
  listeners.forEach((f) => f());
};
/** Ensures the Guardian offers a fresh prompt as soon as a user arrives on the dashboard after logging in. */
export function promptGuideAfterLogin() {
  safely(() => {
    if (sessionStorage.getItem(MODE) !== "on") {
      sessionStorage.setItem(MODE, "ask");
    }
    sessionStorage.removeItem(EXPLORED + "dashboard");
    sessionStorage.removeItem(TOLD);
  }, undefined);
  listeners.forEach((f) => f());
}
/** Whether the visitor has finished looking around a page by themselves (pressed Continue). */
export function useExplored(page: (typeof PAGES)[number]) {
  const done = useSyncExternalStore(
    subscribe,
    () => safely(() => !!sessionStorage.getItem(EXPLORED + page), false),
    () => false
  );
  const finish = useCallback(() => {
    safely(() => sessionStorage.setItem(EXPLORED + page, "1"), undefined);
    listeners.forEach((f) => f());
  }, [page]);
  return [done, finish] as const;
}
/** Chapters the Guardian has already introduced, kept for the visit so coming back never replays the welcome. */
const readTold = (): string[] => safely(() => JSON.parse(sessionStorage.getItem(TOLD) ?? "[]") as string[], []);
const markTold = (chapter: string) => {
  safely(() => sessionStorage.setItem(TOLD, JSON.stringify([...new Set([...readTold(), chapter])])), undefined);
  listeners.forEach((f) => f());
};
export const finishShop = () => {
  safely(() => sessionStorage.setItem(SHOP, "1"), undefined);
  listeners.forEach((f) => f());
};
const finishVoice = () => {
  safely(() => sessionStorage.setItem(VOICE, "1"), undefined);
  listeners.forEach((f) => f());
};
const useMode = (autoAsk = false) =>
  useSyncExternalStore(
    subscribe,
    () => readMode(autoAsk),
    (): Mode => "off"
  );
export const useShopDone = () =>
  useSyncExternalStore(
    subscribe,
    () => safely(() => !!sessionStorage.getItem(SHOP), false),
    () => false
  );
export const useVoiceDone = () =>
  useSyncExternalStore(
    subscribe,
    () => safely(() => !!sessionStorage.getItem(VOICE), false),
    () => false
  );

/** The whole Guardian, hovering on a little thruster. Its left arm is the pointing arm; `aim` swings it to the button. */
function Robot({ mood, aim, mirror = false, className }: { mood: Mood; aim: number | null; mirror?: boolean; className: string }) {
  const mouth = {
    wave: "M48 52c7 9 17 9 24 0",
    point: "M52 53c5 5 11 5 16 0",
    cheer: "M46 50c3 17 25 17 28 0z",
    stern: "M52 57c5-5 11-5 16 0",
  }[mood];
  const accent = mood === "stern" ? RED : GREEN;
  return (
    <svg viewBox="0 0 120 148" aria-hidden="true" className={`overflow-visible ${className}`}>
      <ellipse className="guide-shadow" cx="60" cy="142" rx="28" ry="5" fill={INK} opacity="0.12" />
      <g className="guide-hover" fill="none" {...line} strokeWidth={3.5}>
        <path className="guide-flame" d="M50 114c2 12 6 18 10 22c4-4 8-10 10-22z" fill={GREEN} stroke="none" opacity="0.75" />
        <g transform={mirror ? "translate(120 0) scale(-1 1)" : undefined}>
          {/* the other arm: waves hello, or goes up in a cheer */}
          <g className={mood === "wave" || mood === "cheer" ? "guide-wave" : undefined}>
            <path d={mood === "wave" || mood === "cheer" ? "M82 82c14-2 22-12 24-26" : "M82 82c12 4 18 14 18 24"} />
            <circle cx={mood === "wave" || mood === "cheer" ? 107 : 100} cy={mood === "wave" || mood === "cheer" ? 50 : 111} r="7.5" fill="#ffffff" />
          </g>
          {/* pointing arm: drawn reaching left, then turned toward the button */}
          {aim === null ? (
            <g>
              <path d="M38 82c-12 4-18 14-18 24" />
              <circle cx="20" cy="111" r="7.5" fill="#ffffff" />
            </g>
          ) : (
            <g style={{ transform: `rotate(${aim}deg)`, transformOrigin: "38px 82px", transition: "transform 400ms ease-out" }}>
              <g className="guide-jab">
                <path d="M38 82H12" />
                <path d="M14 73c-8 0-12 4-12 9s4 10 12 10c5 0 8-2 8-6v-9c0-3-3-4-8-4z" fill="#ffffff" />
                <path d="M6 79h-17c-6 0-6 8 0 8h17" fill="#ffffff" />
              </g>
            </g>
          )}
        </g>
        <path d="M38 74c-6 24-2 40 22 42c24-2 28-18 22-42c-4-10-40-10-44 0z" fill="#ffffff" />
        <circle cx="60" cy="94" r="10" stroke={accent} strokeWidth={4} />
        {mood === "stern" ? <path d="M56 90l8 8M64 90l-8 8" stroke={RED} /> : <path d="M55 94l4 4 7-8" stroke={GREEN} />}
        <path d="M60 14c-2-5 2-8 0-12" />
        <circle className="guide-beacon" cx="60" cy="1" r="5" fill={accent} />
        <path d="M24 42c-2-22 14-30 36-30s38 8 36 30c-2 21-15 30-36 30S26 63 24 42z" fill="#ffffff" />
        <circle cx="24" cy="44" r="6" fill={GREEN} />
        <circle cx="96" cy="44" r="6" fill={GREEN} />
        {mood === "cheer" ? (
          <path d="M40 38c4-7 11-7 15 0M65 38c4-7 11-7 15 0" />
        ) : (
          <g className="bot-eyes">
            <circle cx="48" cy="37" r="10" fill="#ffffff" />
            <circle cx="72" cy="37" r="10" fill="#ffffff" />
            <circle cx="48" cy="37" r="4.5" fill={INK} stroke="none" />
            <circle cx="72" cy="37" r="4.5" fill={INK} stroke="none" />
          </g>
        )}
        {mood === "stern" && <path d="M37 24l18 6M83 24l-18 6" />}
        <path d={mouth} fill={mood === "cheer" ? INK : "none"} />
      </g>
    </svg>
  );
}

type Place = Landing & { ring: Box | null; target: string | null; compact: boolean };

/** How much a box would cover things the visitor may want to click. */
function coverCost(box: Box, target: Element) {
  let n = 0;
  for (const fx of [0.15, 0.5, 0.85]) {
    for (const fy of [0.15, 0.5, 0.85]) {
      // The guide itself is skipped, otherwise it would avoid its own last position.
      const hit = document
        .elementsFromPoint(box.x + box.w * fx, box.y + box.h * fy)
        .find((el) => !el.closest("[data-guardian]"))
        ?.closest("button, a, input, select, textarea");
      if (hit && hit !== target) n += 1;
    }
  }
  return n;
}

/** Follows the target button as the page moves, and works out where the robot should hover. */
function usePlace(targets: string[], sceneId: string, bubbleH: number, docked: boolean): Place | null {
  const [place, setPlace] = useState<Place | null>(null);
  const key = targets.join(",");

  useEffect(() => {
    let scrolled = false;
    let last = "";
    const find = () => {
      const view = { w: window.innerWidth, h: window.innerHeight };
      const compact = view.w < 640;
      const el = key
        .split(",")
        .map((name) => document.querySelector<HTMLElement>(`[data-guide="${name}"]`))
        .find((n) => n && n.getClientRects().length > 0);
      if (!el) {
        // Nothing to point at yet: wait in the bottom-left corner.
        last = "";
        setPlace({ side: "right", ring: null, target: null, compact, robot: { ...ROBOT, x: 16, y: view.h - ROBOT.h - 16 }, bubble: { ...BUBBLE, x: 16, y: view.h - ROBOT.h - BUBBLE.h - 20 } });
        return;
      }
      const r = el.getBoundingClientRect();
      if (!scrolled && (r.top < 90 || r.bottom > view.h - 90)) el.scrollIntoView({ block: "center", behavior: "smooth" });
      scrolled = true;
      const ring = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
      const target = el.dataset.guide ?? null;
      const now = `${target},${ring.x},${ring.y},${ring.w},${ring.h},${view.w},${view.h}`;
      if (now === last) return; // only move when the button moves, so the robot does not hop about
      last = now;
      const spot = landing(ring, view, (box) => coverCost(box, el), bubbleH);
      // Instructions that stay up go to the bottom corner, clear of what the visitor has to use.
      const bubble = docked ? { w: BUBBLE.w, h: bubbleH, x: view.w - BUBBLE.w - 16, y: view.h - bubbleH - 16 } : spot.bubble;
      setPlace({ ...spot, bubble, ring, target, compact });
    };
    const first = window.setTimeout(find, 60);
    const timer = window.setInterval(find, 250);
    window.addEventListener("scroll", find, true);
    window.addEventListener("resize", find);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("scroll", find, true);
      window.removeEventListener("resize", find);
    };
  }, [key, sceneId, bubbleH, docked]);

  return place;
}

/** Which way the pointing arm turns: it is drawn reaching left; a robot left of the button is mirrored instead. */
const AIM: Record<Side, number> = { right: 0, left: 0, bottom: 90, top: -90 };

function CloseButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 shrink-0 place-items-center border-2 border-ink bg-paper-raised text-lg leading-none text-ink hover:bg-ink hover:text-paper"
    >
      ×
    </button>
  );
}

/** The numbered "do this, then this" list, and a way past it. */
function Todo({ scene }: { scene: Scene }) {
  const t = useT();
  if (!scene.lines) return null;
  return (
    <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink">
      {scene.lines.map((line) => (
        <li key={line}>{t(line)}</li>
      ))}
    </ol>
  );
}

/** Letters appear one at a time, like a game character talking. */
function useTyped(text: string) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setInterval(() => setN((v) => (instant ? text.length : Math.min(text.length, v + 2))), 30);
    return () => window.clearInterval(timer);
  }, [text]);
  return text.slice(0, n);
}

/**
 * First half of a step: the page blurs, the Guardian arrives in the middle and says what comes next.
 * Click anywhere to go on; it also goes on by itself so nobody is kept waiting.
 */
function Intro({ scene, onDone }: { scene: Scene; onDone: () => void }) {
  const t = useT();
  const text = t(scene.text);
  const typed = useTyped(text);

  useEffect(() => {
    const timer = window.setTimeout(onDone, 2200 + (text.length + (scene.lines?.join(" ").length ?? 0) * 1.4) * 25);
    return () => window.clearTimeout(timer);
  }, [text, onDone, scene.lines]);

  return (
    <div role="dialog" aria-label="Guardian guide" className="guide-curtain fixed inset-0 max-w-[100vw] z-[97] flex items-center justify-center p-4" onClick={onDone}>
      <div className="flex w-full max-w-2xl flex-col items-center gap-2 sm:flex-row sm:items-end sm:gap-6">
        <div className="guide-arrive shrink-0">
          <Robot mood={scene.step ? scene.mood : "wave"} aim={null} className="h-44 w-36 sm:h-64 sm:w-52" />
        </div>
        <div className="guide-speak sketch-card relative w-full bg-paper-raised p-6">
          <span aria-hidden="true" className="sketch-tape" />
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-xs tracking-widest text-verified uppercase">
              Guardian{scene.step ? ` · ${t("Step {n} of {total}", { n: scene.step, total: scene.total ?? scene.step })}` : ""}
            </p>
            <CloseButton onClick={() => setMode("off")} label={t("Close the guide")} />
          </div>
          {scene.step && (
            <div aria-hidden="true" className="mt-3 flex gap-1.5">
              {Array.from({ length: scene.total ?? scene.step }, (_, i) => (
                <span key={i} className={`h-2 flex-1 border border-ink ${i < scene.step! ? "bg-verified" : "bg-paper"}`} />
              ))}
            </div>
          )}
          <p aria-label={text} className="mt-4 min-h-[4rem] font-display text-2xl leading-snug font-semibold tracking-[-0.02em] text-ink">
            {typed}
          </p>
          <Todo scene={scene} />
          <button type="button" onClick={onDone} className="mt-4 border-2 border-ink bg-verified px-5 py-2.5 text-sm font-semibold text-paper shadow-[3px_3px_0_0_var(--ink)]">
            {t("Show me")} →
          </button>
        </div>
      </div>
    </div>
  );
}

/** Four panels around the button: the rest of the page dims and blurs, then clears so it can be read. */
function Veil({ ring }: { ring: Box }) {
  const pad = 8;
  const top = Math.max(0, ring.y - pad);
  const height = ring.h + pad * 2;
  const panels = [
    { left: 0, top: 0, right: 0, height: top },
    { left: 0, top: top + height, right: 0, bottom: 0 },
    { left: 0, top, width: Math.max(0, ring.x - pad), height },
    { left: ring.x + ring.w + pad, top, right: 0, height },
  ];
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[95]">
      {panels.map((style, i) => (
        <div key={i} className="guide-veil absolute" style={style} />
      ))}
    </div>
  );
}

const GOOD = [
  "An agent can never spend past the limits you signed. Fixed rules decide, not the AI.",
  "Money stays locked in simulated escrow until you check the work and release it.",
  "Every step goes into a tamper-evident record that anyone can verify.",
  "You can just talk to it, use it in Hindi, and get GST invoices.",
];
function Points({ title, items, mark, tone }: { title: string; items: string[]; mark: string; tone: string }) {
  const t = useT();
  return (
    <div className="border-2 border-ink bg-paper p-3">
      <p className={`font-mono text-xs tracking-widest uppercase ${tone}`}>{t(title)}</p>
      <ul className="mt-2 space-y-1.5 text-sm text-ink">
        {items.map((item) => (
          <li key={item} className="flex gap-2">
            <span aria-hidden="true" className={tone}>
              {mark}
            </span>
            {t(item)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The first thing a new visitor sees, and what they get back when they call the Guardian. */
function Ask() {
  const t = useT();
  const [why, setWhy] = useState(false);
  return (
    <div role="dialog" aria-label="Guardian guide" className="guide-curtain fixed inset-0 max-w-[100vw] z-[97] flex overflow-y-auto p-4" data-lenis-prevent>
      <div className="m-auto flex w-full max-w-3xl flex-col items-center gap-2 sm:flex-row sm:items-end sm:gap-6">
        {!why && (
          <div className="guide-arrive shrink-0">
            <Robot mood="wave" aim={null} className="h-44 w-36 sm:h-64 sm:w-52" />
          </div>
        )}
        <div className="guide-speak sketch-card relative w-full bg-paper-raised p-6">
          <span aria-hidden="true" className="sketch-tape" />
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-xs tracking-widest text-verified uppercase">Guardian</p>
            <CloseButton onClick={() => setMode("off")} label={t("Close the guide")} />
          </div>
          <p className="mt-3 font-display text-2xl leading-snug font-semibold tracking-[-0.02em] text-ink">
            {why ? t("Why ProofPay") : t("Hi! I'm the Guardian. I'll be guiding you through ProofPay.")}
          </p>
          {why && (
            <div className="mt-4">
              <Points title="What is good" items={GOOD} mark="✓" tone="text-verified" />
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setMode("on")} className="border-2 border-ink bg-verified px-5 py-2.5 text-sm font-semibold text-paper shadow-[3px_3px_0_0_var(--ink)]">
              {t("Guide me")} →
            </button>
            <button type="button" onClick={() => setMode("off")} className="border-2 border-ink bg-paper-raised px-5 py-2.5 text-sm font-semibold text-ink hover:bg-paper">
              {t("I'll explore myself")}
            </button>
            <button type="button" onClick={() => setWhy((v) => !v)} className="text-sm text-ink underline">
              {why ? t("Back") : t("Why ProofPay?")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The Guardian asks first, explains each step in the middle of the screen, then teleports to the button, lights
 * it up and points at it. It only points; the visitor does every click.
 */
export function GuardianGuide({
  scene,
  onContinue,
  onShowcase,
  autoAsk = false,
}: {
  scene: Scene;
  onContinue?: () => void;
  onShowcase?: () => void;
  autoAsk?: boolean;
}) {
  const t = useT();
  const mode = useMode(autoAsk);

  if (mode === "off") {
    return (
      <button
        type="button"
        onClick={() => setMode("on")}
        className="fixed bottom-4 left-4 z-[96] flex items-center gap-2 border-2 border-ink bg-paper-raised py-1 pr-3 pl-2 text-sm font-medium text-ink shadow-[4px_4px_0_0_var(--verified)]"
      >
        <Robot mood="wave" aim={null} className="h-10 w-8" />
        {t("Ask the Guardian")}
      </button>
    );
  }

  return mode === "ask" ? <Ask /> : <Journey scene={scene} onContinue={onContinue} onShowcase={onShowcase} />;
}

function Journey({ scene, onContinue, onShowcase }: { scene: Scene; onContinue?: () => void; onShowcase?: () => void }) {
  // One big introduction per step; the smaller moves inside a step jump straight to the button.
  const chapter = String(scene.step ?? (scene.explore ? scene.id : "hello"));
  const told = useSyncExternalStore(
    subscribe,
    () => readTold().includes(chapter),
    () => false
  );
  const done = useCallback(() => markTold(chapter), [chapter]);

  if (!told && !scene.explore) return <Intro key={chapter} scene={scene} onDone={done} />;
  return <Pointing scene={scene} onContinue={onContinue} onShowcase={onShowcase} />;
}

function Pointing({ scene, onContinue, onShowcase }: { scene: Scene; onContinue?: () => void; onShowcase?: () => void }) {
  const t = useT();
  const place = usePlace(scene.targets, scene.id, scene.lines || scene.showcase ? 330 : BUBBLE.h, !!scene.stay);
  const [pressed, setPressed] = useState<string | null>(null);

  // Once the button is pressed, get out of the way while the app works.
  useEffect(() => {
    let timer = 0;
    const onClick = (e: MouseEvent) => {
      const hit = (e.target as Element).closest?.("[data-guide]")?.getAttribute("data-guide");
      if (!hit || scene.stay || !scene.targets.includes(hit)) return;
      setPressed(`${scene.id}|${hit}`);
      timer = window.setTimeout(() => setPressed(null), 6000);
    };
    document.addEventListener("click", onClick, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("click", onClick, true);
    };
  }, [scene.id, scene.targets, scene.stay]);

  // Only the button that was pressed goes dark: the next one in the same step lights up straight away.
  if (!place || pressed === `${scene.id}|${place.target}`) return null;

  const { robot, bubble, side, ring, compact } = place;
  // A new key replays the teleport: gone from the old spot, beamed in at the new one.
  const jump = `${scene.id}:${place.target}:${side}`;

  return (
    <div data-guardian>
      {ring && (
        <>
          {!scene.stay && <Veil key={`veil:${jump}`} ring={ring} />}
          <div key={`ring:${jump}`} aria-hidden="true" className="guide-ring pointer-events-none fixed z-[95]" style={{ left: ring.x - 8, top: ring.y - 8, width: ring.w + 16, height: ring.h + 16 }} />
        </>
      )}
      <div aria-hidden="true" className="pointer-events-none fixed z-[96]" style={{ left: robot.x, top: robot.y, width: robot.w, height: robot.h }}>
        <div key={jump} className="guide-teleport h-full w-full">
          <Robot mood={scene.mood} aim={ring ? AIM[side] : null} mirror={side === "left"} className="h-full w-full" />
        </div>
        <span key={`burst:${jump}`} className="guide-burst absolute inset-0" />
      </div>
      <aside
        aria-label="Guardian guide"
        className={compact ? "fixed right-3 bottom-3 left-3 z-[96]" : "pointer-events-none fixed z-[96]"}
        // The box hugs the robot: when it sits above the head it grows upward from there.
        style={
          compact
            ? undefined
            : { left: bubble.x, top: bubble.y, width: bubble.w, height: bubble.h, display: "flex", flexDirection: "column", justifyContent: scene.stay || bubble.y < robot.y ? "flex-end" : "flex-start" }
        }
      >
        <div key={jump} role="status" className="guide-speak sketch-card pointer-events-auto relative bg-paper-raised p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-[0.68rem] tracking-widest text-verified uppercase">
              Guardian{scene.step ? ` · ${t("Step {n} of {total}", { n: scene.step, total: scene.total ?? scene.step })}` : ""}
            </p>
            <CloseButton onClick={() => setMode("off")} label={t("Close the guide")} />
          </div>
          <p className="mt-1.5 font-display text-lg leading-snug font-semibold text-ink">{t(scene.text)}</p>
          <Todo scene={scene} />
          {scene.explore && onContinue && (
            <button type="button" onClick={onContinue} className="mt-3 border-2 border-ink bg-verified px-4 py-2 text-sm font-semibold text-paper shadow-[2px_2px_0_0_var(--ink)]">
              {t("Continue")} →
            </button>
          )}
          {scene.skippable === "voice" && (
            <button type="button" onClick={finishVoice} className="mt-3 border-2 border-ink bg-verified px-4 py-2 text-sm font-semibold text-paper">
              {t("Done, next step")} →
            </button>
          )}
          {scene.showcase && onShowcase && (
            <button type="button" onClick={onShowcase} className="mt-3 border-2 border-ink bg-ink px-4 py-2 text-sm font-semibold text-paper hover:bg-authority">
              {t("Open Feature Showcase")} →
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
