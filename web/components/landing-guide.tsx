"use client";

import { GuardianGuide } from "@/components/guardian-guide";
import type { Scene } from "@/lib/guide";

const SCENE: Scene = { id: "landing", targets: ["get-started", "open-app"], text: "Start here. This button takes you into the app.", mood: "wave" };

/** The Guardian on the front page, where a first-time visitor lands. */
export function LandingGuide() {
  return <GuardianGuide scene={SCENE} />;
}
