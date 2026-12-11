"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { GetStartedLink } from "@/components/get-started-link";
import { DiveLink } from "@/components/dive/dive-link";
import { LangToggle, useT } from "@/lib/i18n";

const LINKS = [
  { label: "Problem", to: "problem" },
  { label: "How it works", to: "how-it-works" },
  { label: "Console", to: "console" },
  { label: "Features", to: "features" },
  { label: "Why on-chain", to: "why" },
  { label: "FAQ", to: "faq" },
];

export function SiteNav() {
  const t = useT();
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState<"owner" | "vendor" | null>(null);

  // Signed-in owners get a direct way back to their dashboard.
  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((d: { address: string | null; role: "owner" | "vendor" | null }) => setSignedIn(d.address ? (d.role ?? "owner") : null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 80);
    // Picks up a restored scroll position without setting state inside the effect body.
    const frame = requestAnimationFrame(onScroll);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-300 ${
        solid || open ? "border-b border-line/70 bg-paper/80 backdrop-blur-md" : "bg-transparent"
      }`}
    >
      <nav aria-label="Main" className="flex items-center justify-between gap-6 px-6 py-4 sm:px-10 lg:px-16">
        <DiveLink to="top" className="flex items-center gap-2.5 font-display text-2xl leading-none font-semibold tracking-[-0.035em] text-ink">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.svg" alt="" aria-hidden="true" className="h-7 w-auto" />
          ProofPay
        </DiveLink>

        <ul className="hidden items-center gap-7 whitespace-nowrap xl:flex">
          {LINKS.map((link) => (
            <li key={link.to}>
              <DiveLink to={link.to} className="text-sm text-ink-soft transition-colors hover:text-authority">
                {link.label}
              </DiveLink>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-3 whitespace-nowrap">
          <LangToggle className="hidden sm:inline-flex" />
          <span className="hidden border border-line px-2.5 py-1 font-mono text-[0.7rem] text-ink-soft sm:inline-block">
            Testnet
          </span>
          {signedIn ? (
            <Link
              data-guide="open-app"
              href={signedIn === "vendor" ? "/vendor" : "/dashboard"}
              className="bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-authority focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {signedIn === "vendor" ? t("Vendor dashboard") : t("Owner dashboard")}
            </Link>
          ) : (
            <GetStartedLink className="border-2 border-ink bg-ink px-6 py-2.5 text-sm font-semibold text-paper shadow-[4px_4px_0_0_var(--verified)] transition-all hover:-translate-x-px hover:-translate-y-px hover:bg-verified hover:shadow-[5px_5px_0_0_var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified">
              {t("Get started")}
            </GetStartedLink>
          )}
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="relative h-6 w-6 text-ink xl:hidden"
          >
            <span
              className={`absolute top-1/2 left-0 h-px w-full bg-current transition-transform duration-300 ${
                open ? "rotate-45" : "-translate-y-1.5"
              }`}
            />
            <span
              className={`absolute top-1/2 left-0 h-px w-full bg-current transition-transform duration-300 ${
                open ? "-rotate-45" : "translate-y-1.5"
              }`}
            />
          </button>
        </div>
      </nav>

      {open && (
        <ul className="border-t border-line/70 px-6 py-3 sm:px-10 xl:hidden">
          {LINKS.map((link) => (
            <li key={link.to}>
              <DiveLink to={link.to} onClick={() => setOpen(false)} className="block py-3 text-base text-ink">
                {link.label}
              </DiveLink>
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}
