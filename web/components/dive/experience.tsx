"use client";

import { EndRoom, WhyRoom } from "@/components/rooms/finale-rooms";
import { HeroRoom } from "@/components/rooms/hero-room";
import { ConsoleScroll, FaqScroll, FeaturesScroll, ProblemScroll } from "@/components/rooms/scroll-pages";
import { STEPS, StepRoom } from "@/components/rooms/step-room";
import { DiveStage, type Room } from "./dive-stage";

/**
 * The whole site, in order. The rhythm is the point: dive through the hero,
 * scroll the problem, dive through the seven steps, scroll the console and
 * features, dive into the dark band, scroll the questions, dive out.
 *
 * `id`s are what nav links and the rail jump to; `group` is the name shown
 * beside a run of stops on the rail.
 */
const ROOMS: Room[] = [
  { id: "top", label: "ProofPay", group: "Intro", mode: "dive", node: <HeroRoom /> },
  { id: "problem", label: "The problem", group: "Problem", mode: "scroll", node: <ProblemScroll /> },
  ...STEPS.map((step, i) => ({
    id: step.id,
    label: `${step.word.replace(".", "")} — step ${i + 1} of ${STEPS.length}`,
    group: "How it works",
    mode: "dive" as const,
    node: <StepRoom index={i} />,
  })),
  { id: "console", label: "The Guardian console", group: "Console", mode: "scroll", node: <ConsoleScroll /> },
  { id: "features", label: "What it enforces", group: "Features", mode: "scroll", node: <FeaturesScroll /> },
  { id: "why", label: "Why it needs a blockchain", group: "Why chain", mode: "dive", node: <WhyRoom /> },
  { id: "faq", label: "Questions judges ask", group: "FAQ", mode: "scroll", node: <FaqScroll /> },
  { id: "end", label: "Verify, then pay", group: "End", mode: "dive", node: <EndRoom /> },
];

export function Experience() {
  return <DiveStage rooms={ROOMS} />;
}
