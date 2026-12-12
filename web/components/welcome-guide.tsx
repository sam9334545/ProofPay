"use client";

import { useEffect, useState } from "react";
import { GuardianGuide, useExplored } from "@/components/guardian-guide";
import { exploreScene, type Scene } from "@/lib/guide";

const SCENES: Record<string, Scene> = {
  demo: { id: "demo", targets: ["demo-wallet"], text: "Quickest way in: click this one. No wallet or setup needed.", mood: "wave" },
  metamask: { id: "metamask", targets: ["metamask"], text: "Got a MetaMask account? You can use this button instead.", mood: "point" },
  owner: { id: "owner", targets: ["role-owner"], text: "To try the whole flow, choose Owner here.", mood: "point" },
  details: { id: "details", targets: ["wizard-continue"], text: "Type any organisation and your name, then continue.", mood: "point" },
  open: { id: "open", targets: ["wizard-open"], text: "You're in! Open your dashboard and I'll walk you through it.", mood: "cheer" },
  back: { id: "back", targets: ["go-dashboard"], text: "Welcome back! Go to your dashboard.", mood: "cheer" },
};

/** Reads which sign-in screen is showing from the page itself, so the wizard needs only data-guide marks. */
export function WelcomeGuide() {
  const [screen, setScreen] = useState<string | null>(null);
  const [askedDemo, setAskedDemo] = useState(false);
  const [explored, finishExplore] = useExplored("welcome");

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

  // First the demo wallet (the quick way in), then the MetaMask button for people who have one.
  useEffect(() => {
    if (screen !== "door" || askedDemo || !explored) return;
    // Count from when the hand is actually on the demo button, not while the Guardian is still talking.
    let shown = 0;
    const timer = window.setInterval(() => {
      if (!document.querySelector(".guide-ring")?.getClientRects().length) return;
      if (++shown >= 12) setAskedDemo(true);
    }, 250);
    return () => window.clearInterval(timer);
  }, [screen, askedDemo, explored]);

  if (!screen) return null;
  // On the very first screen the visitor may want to look around before being pointed anywhere.
  if (screen === "door" && !explored) return <GuardianGuide scene={exploreScene("welcome")} onContinue={finishExplore} />;
  return <GuardianGuide scene={SCENES[screen === "door" ? (askedDemo ? "metamask" : "demo") : screen]} />;
}
