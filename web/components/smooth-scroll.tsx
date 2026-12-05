"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useReducedMotion } from "@/lib/use-reduced-motion";

gsap.registerPlugin(ScrollTrigger);

declare global {
  interface Window {
    /** Exposed so the dive rail can glide to a room instead of jumping. */
    diveLenis?: Lenis;
  }
}

/**
 * Wires Lenis smooth scroll into GSAP's ScrollTrigger so every scroll-driven
 * animation (the story stage included) scrubs against the same virtual
 * scroll position instead of the raw, janky native one.
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const lenisRef = useRef<Lenis | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      return;
    }

    // Low lerp = a long, weighty glide, so the dive keeps carrying you a beat after the wheel stops.
    const lenis = new Lenis({
      lerp: 0.16,
      smoothWheel: true,
      syncTouch: false,
    });
    lenisRef.current = lenis;
    window.diveLenis = lenis;

    lenis.on("scroll", ScrollTrigger.update);

    const onTick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(onTick);
      lenis.destroy();
      lenisRef.current = null;
      window.diveLenis = undefined;
    };
  }, [reducedMotion]);

  return <>{children}</>;
}
