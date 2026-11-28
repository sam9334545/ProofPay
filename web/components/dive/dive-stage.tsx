"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";

/**
 * "dive": a one-screen room in depth. It approaches from the distance, holds
 *   while you read it, and rushes past.
 * "scroll": ordinary vertical scrolling through a taller page. Its blocks still
 *   arrive from depth as they rise into view.
 */
export type Room = {
  id: string;
  label: string;
  group: string;
  mode?: "dive" | "scroll";
  node: ReactNode;
};

/** Viewport heights of scroll between one dive room and the next. */
const PER = 0.75;
/** How far apart dive rooms sit in depth, in CSS px along the camera axis. */
const Z = 280;
const PERSPECTIVE = 1100;
/** Where a scroll section's top rests, in px from the top, when you jump to it. */
const SCROLL_REST = 100;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
/** Dwell near the ends, move quickly through the middle. */
const hold = (x: number) => smooth((x - 0.06) / 0.88);

/** Raw distance in rooms (> 0 still ahead, < 0 passed) → eased distance that lingers at 0. */
function easeDistance(D: number) {
  if (D >= 1) return D;
  if (D >= 0) return 1 - hold(1 - D);
  return -hold(-D);
}

type Seg = { mode: "dive" | "scroll"; y0: number; H: number; anchor: number };

/**
 * Lays every segment along one scroll axis. A dive room occupies a point (its
 * `y0`, where it holds); a scroll section occupies a run of `H` px of content
 * that travels from below the fold to above the top. Neighbours overlap a
 * little so the handoff is a crossfade, never an empty screen.
 */
function layoutSegments(rooms: Room[], vh: number, heights: number[]): Seg[] {
  const per = vh * PER;
  const segs: Seg[] = [];
  rooms.forEach((room, k) => {
    const mode = room.mode ?? "dive";
    const prev = segs[k - 1];
    let y0 = 0;
    if (prev) {
      if (mode === "dive") {
        y0 = prev.mode === "dive" ? prev.y0 + per : prev.y0 + vh + prev.H - 0.4 * vh + per;
      } else {
        y0 = prev.mode === "dive" ? prev.y0 + 0.1 * per : prev.y0 + prev.H;
      }
    }
    segs.push({
      mode,
      y0,
      H: heights[k] ?? 0,
      anchor: mode === "dive" ? y0 : y0 + vh - SCROLL_REST,
    });
  });
  return segs;
}

const maxScroll = (segs: Seg[]) => {
  const last = segs[segs.length - 1];
  return last ? (last.mode === "dive" ? last.y0 : last.y0 + last.H) : 0;
};

/** Scroll position → fractional segment index, interpolating between anchors. */
function yToPos(segs: Seg[], y: number) {
  if (segs.length < 2) return 0;
  if (y <= segs[0].anchor) return 0;
  for (let k = 0; k < segs.length - 1; k++) {
    const a = segs[k].anchor;
    const b = segs[k + 1].anchor;
    if (y < b) return k + (y - a) / Math.max(b - a, 1);
  }
  return segs.length - 1;
}
function posToY(segs: Seg[], pos: number) {
  const k = clamp(Math.floor(pos), 0, segs.length - 2);
  const f = pos - k;
  const a = segs[k]?.anchor ?? 0;
  const b = segs[k + 1]?.anchor ?? a;
  return a + (b - a) * clamp(f, 0, 1);
}

function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/** Diving needs room to breathe; narrow or short screens get the stacked layout instead. */
function useCanDive() {
  return useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth >= 900 && window.innerHeight >= 520,
    () => false
  );
}

export function DiveStage({ rooms }: { rooms: Room[] }) {
  const reducedMotion = useReducedMotion();
  const canDive = useCanDive();
  return canDive && !reducedMotion ? <Dive rooms={rooms} /> : <Flat rooms={rooms} reduced={reducedMotion} />;
}

/** Stacked fallback: each room is an ordinary section that plays its entrance once when it scrolls into view. */
function Flat({ rooms, reduced }: { rooms: Room[]; reduced: boolean }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // Tall pages reveal block by block as each one arrives, so give every block its own trigger.
    const blocks = Array.from(el.querySelectorAll<HTMLElement>("[data-block]"));
    blocks.forEach((b) => b.classList.add("flat"));
    const items = [...Array.from(el.querySelectorAll<HTMLElement>("[data-room]")), ...blocks];

    let io: IntersectionObserver | undefined;
    if (reduced) {
      items.forEach((item) => (item.dataset.active = "true"));
    } else {
      io = new IntersectionObserver(
        (entries) =>
          entries.forEach((entry) => {
            if (entry.isIntersecting) (entry.target as HTMLElement).dataset.active = "true";
          }),
        { rootMargin: "-10% 0px -10% 0px" }
      );
      items.forEach((item) => io!.observe(item));
    }

    const onGoto = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      document.getElementById(id)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    };
    window.addEventListener("dive:goto", onGoto);
    return () => {
      io?.disconnect();
      window.removeEventListener("dive:goto", onGoto);
    };
  }, [reduced]);

  return (
    <div ref={root}>
      {rooms.map((room) => (
        <section
          key={room.id}
          id={room.id}
          data-room
          data-active="false"
          aria-label={room.label}
          className={`group flat relative px-6 sm:px-10 lg:px-16 ${
            room.mode === "scroll" ? "py-6" : "flex min-h-svh items-center py-24"
          }`}
        >
          <div className="mx-auto w-full max-w-[88rem]">{room.node}</div>
        </section>
      ))}
    </div>
  );
}

type BlockInfo = { el: HTMLElement; top: number; h: number };

function Dive({ rooms }: { rooms: Room[] }) {
  const N = rooms.length;
  const spacer = useRef<HTMLDivElement>(null);
  const roomEls = useRef<(HTMLDivElement | null)[]>([]);
  const innerEls = useRef<(HTMLDivElement | null)[]>([]);
  const thumb = useRef<HTMLDivElement>(null);
  const segsRef = useRef<Seg[]>([]);
  const blocksRef = useRef<BlockInfo[][]>([]);
  const [current, setCurrent] = useState(0);

  const scrollToY = useCallback((y: number, immediate = false) => {
    if (window.diveLenis) window.diveLenis.scrollTo(y, { immediate, duration: 1.7 });
    else window.scrollTo({ top: y });
  }, []);
  const goto = useCallback(
    (i: number) => {
      const seg = segsRef.current[clamp(i, 0, N - 1)];
      if (seg) scrollToY(seg.anchor);
    },
    [N, scrollToY]
  );
  const scrub = useCallback(
    (ratio: number) => scrollToY(posToY(segsRef.current, ratio * (N - 1)), true),
    [N, scrollToY]
  );

  useEffect(() => {
    document.documentElement.classList.add("dive-mode");

    /** Re-measure everything that depends on content or viewport size. */
    const relayout = () => {
      const vh = window.innerHeight;
      const heights = rooms.map((room, i) =>
        room.mode === "scroll" ? (roomEls.current[i]?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0 : 0
      );
      segsRef.current = layoutSegments(rooms, vh, heights);
      if (spacer.current) spacer.current.style.height = `${maxScroll(segsRef.current) + vh}px`;

      // Dive rooms taller than the screen shrink to fit.
      const avail = vh - 120;
      rooms.forEach((room, i) => {
        const inner = innerEls.current[i];
        if (room.mode === "scroll" || !inner) return;
        inner.style.setProperty("--fit", "1");
        inner.style.setProperty("--fit", String(Math.min(1, avail / Math.max(inner.scrollHeight, 1))));
      });

      // Where each block sits inside its scroll section, measured with transforms cleared.
      rooms.forEach((room, i) => {
        if (room.mode !== "scroll") return;
        const content = roomEls.current[i]?.firstElementChild as HTMLElement | null;
        if (!content) return;
        const found = Array.from(content.querySelectorAll<HTMLElement>("[data-block]"));
        found.forEach((b) => (b.style.transform = "none"));
        const base = content.getBoundingClientRect().top;
        blocksRef.current[i] = found.map((el) => {
          const r = el.getBoundingClientRect();
          return { el, top: r.top - base, h: r.height };
        });
      });
    };
    relayout();

    const ro = new ResizeObserver(relayout);
    roomEls.current.forEach((el, i) => {
      const target = rooms[i]?.mode === "scroll" ? el?.firstElementChild : innerEls.current[i];
      if (target) ro.observe(target);
    });
    window.addEventListener("resize", relayout);
    document.fonts?.ready.then(relayout);

    const hash = decodeURIComponent(window.location.hash.slice(1));
    const start = rooms.findIndex((r) => r.id === hash);
    if (start > 0) window.scrollTo({ top: segsRef.current[start].anchor });

    let raf = 0;
    let last = performance.now();
    let curY = window.scrollY;
    let shown = -1;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const vh = window.innerHeight;
      const per = vh * PER;
      const segs = segsRef.current;

      const target = clamp(window.scrollY, 0, maxScroll(segs));
      curY += (target - curY) * (1 - Math.exp(-dt * 16));
      if (Math.abs(target - curY) < 0.4) curY = target;

      for (let i = 0; i < N; i++) {
        const el = roomEls.current[i];
        const seg = segs[i];
        if (!el || !seg) continue;

        if (seg.mode === "dive") {
          const d = easeDistance((seg.y0 - curY) / per); // > 0: still ahead, < 0: already passed
          const op = d >= 0 ? clamp(1 - d * 0.8, 0, 1) : clamp(1 + d * 2.4, 0, 1);

          if (op < 0.01) {
            if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
            if (el.dataset.active !== "false") el.dataset.active = "false";
            continue;
          }

          // The opening is a true dive: deep travel, blur, tilt. Everything after is gentler, closer to ordinary scrolling.
          const big = i === 0;
          const zk = big ? 1300 : Z;
          const yk = big ? vh * 0.2 : vh * 0.6;
          const blurMax = big ? 9 : 1.5;
          const tilt = big ? 7 : 0.6;
          const blur = d >= 0 ? Math.min(d * blurMax * 0.8, blurMax) : Math.min(-d * blurMax * 1.2, blurMax);
          const on = Math.abs(d) < 0.38;
          el.style.visibility = "visible";
          el.style.transform = `translate3d(0,${(d * yk).toFixed(1)}px,${(-d * zk).toFixed(1)}px) rotateX(${(clamp(d, -1, 1) * tilt).toFixed(2)}deg)`;
          el.style.setProperty("--a", (d >= 0 ? clamp(1 - d, 0, 1) : 1).toFixed(3));
          el.style.opacity = op.toFixed(3);
          el.style.filter = blur > 0.4 ? `blur(${blur.toFixed(1)}px)` : "none";
          el.style.zIndex = String(500 - Math.round(d * 10));
          el.style.pointerEvents = on ? "auto" : "none";
          const active = on ? "true" : "false";
          if (el.dataset.active !== active) el.dataset.active = active;
          continue;
        }

        // Scroll section: content travels up at exactly the speed of the scroll.
        const top = vh - (curY - seg.y0);
        if (top > vh + 40 || top + seg.H < -40) {
          if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
          continue;
        }
        el.style.visibility = "visible";
        el.style.zIndex = "450";
        el.style.transform = `translate3d(0,${top.toFixed(1)}px,0)`;

        for (const b of blocksRef.current[i] ?? []) {
          const bTop = top + b.top;
          const bBottom = bTop + b.h;
          if (bTop > vh + 80 || bBottom < -80) {
            if (b.el.style.visibility !== "hidden") b.el.style.visibility = "hidden";
            continue;
          }
          // arrival: 0 as the block's top crosses the fold, 1 once it's well into view
          const a = clamp((vh - bTop) / (vh * 0.6), 0, 1);
          // leaving: 1 until the block's bottom nears the top of the screen, then 0
          const e = clamp(bBottom / (vh * 0.28), 0, 1);
          // Inherit rather than force "visible": a block must never outlive its hidden section.
          b.el.style.visibility = "";
          b.el.style.setProperty("--a", a.toFixed(3));
          b.el.style.opacity = (clamp(a * 2.2, 0, 1) * clamp(e * 1.5, 0, 1)).toFixed(3);
          b.el.style.filter = "none";
          // Ordinary scrolling: a soft rise and fade, with only a hint of depth.
          b.el.style.transform = `translate3d(0,${((1 - a) * 36).toFixed(1)}px,${(-(1 - a) * 90).toFixed(1)}px)`;
          const active = a > 0.55 && e > 0.3 ? "true" : "false";
          if (b.el.dataset.active !== active) b.el.dataset.active = active;
        }
      }

      const pos = yToPos(segs, curY);
      if (thumb.current) thumb.current.style.top = `${(pos / Math.max(N - 1, 1)) * 100}%`;
      const idx = Math.round(pos);
      if (idx !== shown) {
        shown = idx;
        setCurrent(idx);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onGoto = (e: Event) => {
      const idx = rooms.findIndex((r) => r.id === (e as CustomEvent<string>).detail);
      if (idx >= 0) goto(idx);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      const here = Math.round(yToPos(segsRef.current, window.scrollY));
      if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        goto(e.key === "Home" ? 0 : N - 1);
        return;
      }
      // Inside a scroll section the keys keep their ordinary scrolling job.
      if (segsRef.current[here]?.mode === "scroll") return;
      let next: number | null = null;
      if (["ArrowDown", "ArrowRight", "PageDown"].includes(e.key)) next = here + 1;
      else if (["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key)) next = here - 1;
      else if (e.key === " " && !t.closest("button, a, summary")) next = here + (e.shiftKey ? -1 : 1);
      if (next === null) return;
      e.preventDefault();
      goto(next);
    };
    window.addEventListener("dive:goto", onGoto);
    window.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", relayout);
      window.removeEventListener("dive:goto", onGoto);
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("dive-mode");
    };
  }, [N, rooms, goto]);

  return (
    <>
      {/* Supplies the scroll distance; the stage itself never moves. */}
      <div ref={spacer} aria-hidden="true" />
      <div
        className="fixed inset-0 z-0 overflow-hidden"
        style={{ perspective: `${PERSPECTIVE}px`, perspectiveOrigin: "50% 44%" }}
      >
        {rooms.map((room, i) =>
          room.mode === "scroll" ? (
            <div
              key={room.id}
              id={room.id}
              ref={(el) => {
                roomEls.current[i] = el;
              }}
              data-room
              data-active="false"
              role="region"
              aria-label={room.label}
              style={{ visibility: "hidden" }}
              className="absolute inset-x-0 top-0 will-change-transform"
            >
              <div className="relative mx-auto w-full max-w-[88rem] px-6 sm:px-10 lg:px-24">{room.node}</div>
            </div>
          ) : (
            <div
              key={room.id}
              id={room.id}
              ref={(el) => {
                roomEls.current[i] = el;
              }}
              data-room
              data-active="false"
              role="region"
              aria-label={room.label}
              style={{ visibility: "hidden" }}
              className="group absolute inset-0 flex items-center justify-center px-6 pt-16 will-change-[transform,opacity,filter] sm:px-10 lg:px-24"
            >
              <div
                ref={(el) => {
                  innerEls.current[i] = el;
                }}
                style={{ transform: "scale(var(--fit, 1))" }}
                className="w-full max-w-[88rem]"
              >
                {room.node}
              </div>
            </div>
          )
        )}
      </div>
      <Rail rooms={rooms} current={current} thumb={thumb} goto={goto} scrub={scrub} />
    </>
  );
}

/** The scrollbar, redrawn as a depth gauge: one tick per room or section, group names beside their first stop. */
function Rail({
  rooms,
  current,
  thumb,
  goto,
  scrub,
}: {
  rooms: Room[];
  current: number;
  thumb: React.RefObject<HTMLDivElement | null>;
  goto: (i: number) => void;
  scrub: (ratio: number) => void;
}) {
  const N = rooms.length;
  const strip = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const ratioAt = (clientY: number) => {
    const box = strip.current!.getBoundingClientRect();
    return clamp((clientY - box.top) / box.height, 0, 1);
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrub(ratioAt(e.clientY));
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging.current) scrub(ratioAt(e.clientY));
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const activeGroup = rooms[current]?.group;

  return (
    <nav aria-label="Rooms" className="fixed top-1/2 right-5 z-30 h-[62vh] w-44 -translate-y-1/2 select-none">
      <div ref={strip} className="absolute inset-y-0 right-0 w-px bg-line-strong" />

      {rooms.map((room, i) => {
        const start = i === 0 || room.group !== rooms[i - 1].group;
        const passed = i <= current;
        const scrolls = room.mode === "scroll";
        return (
          <button
            key={room.id}
            type="button"
            onClick={() => goto(i)}
            aria-label={`Go to ${room.label}`}
            aria-current={i === current ? "true" : undefined}
            style={{ top: `${(i / Math.max(N - 1, 1)) * 100}%` }}
            className="group/tick absolute right-0 flex -translate-y-1/2 items-center gap-3 py-1 pl-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {start && (
              <span
                className={`font-mono text-[0.68rem] transition-colors ${
                  room.group === activeGroup ? "text-ink" : "text-ink-soft/55 group-hover/tick:text-ink"
                }`}
              >
                {room.group}
              </span>
            )}
            {/* Scroll sections get a taller tick than the dive rooms, so the rhythm of the page is readable. */}
            <span
              className={`block transition-all group-hover/tick:w-5 ${scrolls ? "h-[5px] w-3" : "h-px"} ${
                !scrolls ? (start ? "w-4" : "w-2") : ""
              } ${passed ? "bg-ink" : "bg-line-strong"}`}
            />
          </button>
        );
      })}

      {/* Drag handle: a wider strip over the line, so the thumb is easy to grab. */}
      <div
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="absolute inset-y-0 -right-2 w-[17px] cursor-grab touch-none active:cursor-grabbing"
      >
        <div ref={thumb} className="pointer-events-none absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 bg-ink ring-4 ring-paper" style={{ top: 0 }} />
      </div>

      <p className="absolute -bottom-9 right-0 font-mono text-[0.68rem] text-ink-soft tabular-nums">
        {String(current + 1).padStart(2, "0")} / {String(N).padStart(2, "0")}
      </p>
    </nav>
  );
}
