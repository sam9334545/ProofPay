"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";

/** Link to /welcome that plays a short wipe from the button before navigating. */
export function GetStartedLink({ className, children }: { className?: string; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [wipe, setWipe] = useState<{ x: number; y: number } | null>(null);

  // Warm the route so the wipe is followed straight away by the page, not a loading gap.
  useEffect(() => {
    router.prefetch("/welcome");
    router.prefetch("/dashboard");
  }, [router]);

  // This page stays mounted while /welcome is open. Clear the black wipe whenever the route
  // changes (and when the page is revealed again), or "Back to site" lands on a stuck overlay.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setWipe(null));
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  useEffect(() => {
    const clear = (e: PageTransitionEvent) => {
      if (e.persisted) setWipe(null);
    };
    window.addEventListener("pageshow", clear);
    return () => window.removeEventListener("pageshow", clear);
  }, []);

  function resolveTarget(): Promise<string> {
    return fetch("/api/auth/session")
      .then((r) => r.json())
      .then(async (d: { address: string | null; role: "owner" | "vendor" | null }) => {
        if (!d.address || !d.role) return "/welcome";
        const acc = await fetch("/api/market/account").then((x) => x.json()).catch(() => null);
        return acc?.account ? (d.role === "vendor" ? "/vendor" : "/dashboard") : "/welcome";
      })
      .catch(() => "/welcome");
  }

  function go(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (wipe) return;
    // Resolve the destination while the wipe plays: signed-in users with an account go straight
    // to their dashboard instead of bouncing through /welcome first.
    const target = resolveTarget();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) {
      const r = e.currentTarget.getBoundingClientRect();
      setWipe({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    }
    const wait = new Promise((res) => window.setTimeout(res, reduced ? 0 : 480));
    Promise.all([target, wait]).then(([href]) => router.push(href));
  }

  return (
    <>
      <a href="/welcome" data-guide="get-started" onClick={go} className={className}>
        {children}
      </a>
      {wipe && (
        <div
          aria-hidden="true"
          className="wipe-out pointer-events-none fixed inset-0 z-[100] bg-ink"
          style={{ "--wx": `${wipe.x}px`, "--wy": `${wipe.y}px` } as React.CSSProperties}
        />
      )}
    </>
  );
}
