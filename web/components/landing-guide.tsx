"use client";

import { GuardianGuide, useExplored } from "@/components/guardian-guide";
import { exploreScene, type Scene } from "@/lib/guide";

const SCENE: Scene = { id: "landing", targets: ["get-started", "open-app"], text: "Start here. This button takes you into the app.", mood: "wave" };

/** The Guardian on the front page: first the visitor looks around by themselves, then it points the way in. */
export function LandingGuide() {
  const [explored, finish] = useExplored("landing");
  return <GuardianGuide scene={explored ? SCENE : exploreScene("landing")} onContinue={finish} />;
}
