"use client";

import { useRouter } from "next/navigation";
import { useState, type MouseEvent, type ReactNode } from "react";

/** Link to /welcome that plays a short wipe from the button before navigating. */
export function GetStartedLink({ className, children }: { className?: string; children: ReactNode }) {
  const router = useRouter();
  const [wipe, setWipe] = useState<{ x: number; y: number } | null>(null);

  function go(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (wipe) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.push("/welcome");
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    setWipe({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    window.setTimeout(() => router.push("/welcome"), 520);
  }

  return (
    <>
      <a href="/welcome" onClick={go} className={className}>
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
