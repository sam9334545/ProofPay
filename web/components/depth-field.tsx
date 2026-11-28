"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";

/**
 * A fixed field of registration marks laid out in depth. Scrolling flies the
 * camera forward through it — so moving down the page reads as travelling
 * into it, not sliding past it. Fast scrolls stretch marks into streaks; at
 * rest the field keeps drifting forward slowly and breathing.
 */

const DEPTH = 1600;
const SCROLL_TO_Z = 0.25; // world units travelled per pixel scrolled
const IDLE_SPEED = 3; // world units per second when nobody is scrolling

type Mark = { x: number; y: number; z: number; cross: boolean };

function makeMarks(count: number): Mark[] {
  // Deterministic, so server and every reload agree on the layout.
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, (_, i) => ({
    x: (rand() * 2 - 1) * 900,
    y: (rand() * 2 - 1) * 600,
    z: rand() * DEPTH,
    cross: i % 3 === 0,
  }));
}

export function DepthField() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;

    const marks = makeMarks(window.innerWidth < 768 ? 90 : 170);
    let w = 0;
    let h = 0;
    let focal = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      focal = Math.min(w, h) * 0.9;
    };
    resize();
    window.addEventListener("resize", resize);

    let idleZ = 0;
    let lastScroll = window.scrollY;
    let velocity = 0; // smoothed px per frame
    let last = performance.now();
    let frame = 0;

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;

      const scroll = window.scrollY;
      velocity += (scroll - lastScroll - velocity) * 0.18;
      lastScroll = scroll;
      if (!reducedMotion) idleZ += IDLE_SPEED * dt;

      const camZ = scroll * SCROLL_TO_Z + idleZ;
      // The whole field inhales slowly, on its own clock.
      const breath = reducedMotion ? 1 : 0.82 + 0.18 * Math.sin(t * 0.7);
      const streak = Math.min(Math.abs(velocity) * SCROLL_TO_Z * 0.8, 70) * Math.sign(velocity);

      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h * 0.46;

      for (const m of marks) {
        // Distance ahead of the camera, wrapped so the field never runs out.
        const dz = (((m.z - camZ) % DEPTH) + DEPTH) % DEPTH;
        if (dz < 8) continue;
        const f = focal / dz;
        const sx = cx + m.x * f;
        const sy = cy + m.y * f;
        if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) continue;

        // Fog both ends: invisible far away, and fading just before it passes the camera.
        const far = Math.min(1, (DEPTH - dz) / (DEPTH * 0.45));
        const near = Math.min(1, dz / 90);
        const alpha = 0.32 * far * near * breath;
        if (alpha < 0.01) continue;

        const size = Math.min(7, Math.max(1, f * 7));
        ctx.strokeStyle = `rgba(17,19,24,${alpha})`;
        ctx.fillStyle = `rgba(17,19,24,${alpha})`;
        ctx.lineWidth = 1;

        if (Math.abs(streak) > 6) {
          // Where this mark was a moment ago, given the current speed — the streak.
          const f2 = focal / Math.max(8, dz + streak);
          ctx.beginPath();
          ctx.moveTo(cx + m.x * f2, cy + m.y * f2);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }

        if (m.cross) {
          ctx.beginPath();
          ctx.moveTo(sx - size, sy);
          ctx.lineTo(sx + size, sy);
          ctx.moveTo(sx, sy - size);
          ctx.lineTo(sx, sy + size);
          ctx.stroke();
        } else {
          const s = size * 0.45;
          ctx.fillRect(sx - s / 2, sy - s / 2, s, s);
        }
      }

      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    // Don't burn a frame loop in a background tab.
    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reducedMotion]);

  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />;
}
