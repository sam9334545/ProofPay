"use client";

import { useEffect, useState } from "react";
import { GuardianGuide } from "@/components/guardian-guide";
import type { Scene } from "@/lib/guide";

const SCENES: Record<string, Scene> = {
  metamask: { id: "metamask", targets: ["metamask"], text: "Got a MetaMask account? Use this button.", mood: "wave" },
  demo: { id: "demo", targets: ["demo-wallet"], text: "Judging us? Click this one instead. No wallet or setup needed.", mood: "point" },
  owner: { id: "owner", targets: ["role-owner"], text: "To try the whole flow, choose Owner here.", mood: "point" },
  details: { id: "details", targets: ["wizard-continue"], text: "Type any organisation and your name, then continue.", mood: "point" },
  open: { id: "open", targets: ["wizard-open"], text: "You're in! Open your dashboard and I'll walk you through it.", mood: "cheer" },
  back: { id: "back", targets: ["go-dashboard"], text: "Welcome back! Go to your dashboard.", mood: "cheer" },
};

/** Reads which sign-in screen is showing from the page itself, so the wizard needs only data-guide marks. */
export function WelcomeGuide() {
  const [screen, setScreen] = useState<string | null>(null);
  const [askedMetaMask, setAskedMetaMask] = useState(false);

  useEffect(() => {
    const has = (name: string) => !!document.querySelector(`[data-guide="${name}"]`);
    const look = () => {
      const owner = document.querySelector('[data-guide="role-owner"]')?.getAttribute("aria-checked");
      setScreen(
        has("wizard-open") ? "open" : has("wizard-continue") ? "details" : has("go-dashboard") ? "back" : has("demo-wallet") ? (owner === "false" ? "owner" : "door") : null
      );
    };
    const first = window.setTimeout(look, 900); // after the entrance wipe
    const timer = window.setInterval(look, 300);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);

  // First the MetaMask button, then the one a judge actually wants.
  useEffect(() => {
    if (screen !== "door" || askedMetaMask) return;
    // Count from when the hand is actually on the MetaMask button, not while the Guardian is still talking.
    let shown = 0;
    const timer = window.setInterval(() => {
      if (!document.querySelector(".guide-ring")?.getClientRects().length) return;
      if (++shown >= 12) setAskedMetaMask(true);
    }, 250);
    return () => window.clearInterval(timer);
  }, [screen, askedMetaMask]);

  if (!screen) return null;
  return <GuardianGuide scene={SCENES[screen === "door" ? (askedMetaMask ? "demo" : "metamask") : screen]} />;
}
