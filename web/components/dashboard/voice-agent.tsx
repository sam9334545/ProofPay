"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { GuardianBot } from "@/components/guardian-bot";
import {
  CURRENCY,
  categoryLabel,
  find,
  isLive,
  money,
  nextName,
  remaining,
  ttlLabel,
  validateDraft,
  type Agent,
  type Category,
  type Draft,
} from "@/lib/agents";
import { guessCategory } from "@/lib/voice-parse";
import { createSpeaker, interpretStream, micSupported, say, startRecording, stopSpeaking, transcribe } from "@/lib/voice";

type Result = { ok: true; agent: Agent } | { ok: false; error: string };
type Pending = {
  kind: "root" | "helper";
  task?: string;
  category?: Category;
  budget?: number;
  parentName?: string;
  ttlHours?: number;
  mode?: "autonomous" | "ask_owner";
  priority?: "speed" | "price" | "quality";
};
type Proposal = { draft: Draft; name: string; parentName: string | null; priority?: "speed" | "price" | "quality" };
type Line = { who: "you" | "guardian"; text: string };
type Status = "idle" | "listening" | "thinking" | "speaking";

const EXAMPLES = [
  "I need 100 laptops with 16 GB, budget 45 lakh",
  "I need data cleaning done, your budget is 5000",
  "Add a helper to Agent A with 1000",
  "Yes, go ahead",
];

const STATUS_TEXT: Record<Status, string> = {
  idle: "Tap the mic and talk",
  listening: "Listening… tap again when you are done",
  thinking: "Okay, let me see…",
  speaking: "Speaking… tap the mic to skip",
};

export function VoiceAgent({
  agents,
  onCreate,
  onRequest,
}: {
  agents: Agent[];
  onCreate: (draft: Draft, via: Agent["via"]) => Promise<Result>;
  /** A chance to take the turn first (buying goods). Returns what to say, or null to carry on as usual. */
  onRequest?: (text: string) => Promise<string | null>;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [log, setLog] = useState<Line[]>([]);
  const [proposal, setProposalState] = useState<Proposal | null>(null);
  const [typed, setTyped] = useState("");
  const [muted, setMuted] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem("pp_sound") === "off";
    } catch {
      return false;
    }
  });
  const rec = useRef<{ stop: () => Promise<Blob> } | null>(null);
  const busy = useRef(false);

  // The conversation outlives any single render, so keep the latest values in refs.
  const agentsRef = useRef(agents);
  const pendingRef = useRef<Pending | null>(null);
  const proposalRef = useRef<Proposal | null>(null);
  const mutedRef = useRef(muted);
  const logListRef = useRef<HTMLUListElement | null>(null);
  const proposalBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    agentsRef.current = agents;
  }, [agents]);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  useEffect(() => {
    if (logListRef.current) logListRef.current.scrollTop = logListRef.current.scrollHeight;
  }, [log.length]);
  useEffect(() => {
    if (proposal && proposalBoxRef.current) {
      proposalBoxRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [proposal]);

  const setProposal = (p: Proposal | null) => {
    proposalRef.current = p;
    setProposalState(p);
  };
  const add = (who: Line["who"], text: string) => setLog((l) => [...l.slice(-7), { who, text }]);

  const speak = async (text: string) => {
    add("guardian", text);
    if (mutedRef.current) return;
    setStatus("speaking");
    await say(text);
  };

  const confirm = async () => {
    const p = proposalRef.current;
    if (!p) return speak("There is nothing to confirm yet. Tell me the job and the budget.");
    const res = await onCreate(p.draft, "voice");
    setProposal(null);
    if (!res.ok) return speak(res.error);
    await speak(`Created ${res.agent.name} with ${money(res.agent.budget)} ${CURRENCY}. Please sign its limits with your wallet so it can spend.`);
  };

  const confirmByButton = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await confirm();
    } finally {
      busy.current = false;
      setStatus("idle");
    }
  };

  const cancel = async (say = true) => {
    pendingRef.current = null;
    setProposal(null);
    if (say) await speak("Okay, cancelled. Nothing was created.");
  };

  const run = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy.current) return;
    busy.current = true;
    add("you", text);
    setStatus("thinking");
    try {
      const taken = onRequest ? await onRequest(text) : null;
      if (taken !== null) return await speak(taken);
      const live = agentsRef.current.filter((a) => isLive(a));
      // Speak the reply as it is written. Only plain answers are spoken live; setting up an agent is
      // announced by the app itself, so those words are never spoken twice.
      const sp = mutedRef.current ? null : createSpeaker();
      let streaming = false;
      let ackTimer: number | undefined;
      if (sp) ackTimer = window.setTimeout(() => !streaming && !sp.started() && sp.push("Okay, let me see. "), 900);
      const it = await interpretStream(
        text,
        {
          agents: live.map((a) => ({ name: a.name, left: remaining(agentsRef.current, a), category: a.category })),
          pending: pendingRef.current,
        },
        {
          onIntent: (i) => {
            window.clearTimeout(ackTimer);
            streaming = i === "chat" || i === "need_info";
            if (streaming) setStatus("speaking");
          },
          onReply: (d) => {
            if (streaming) sp?.push(d);
          },
        }
      );
      window.clearTimeout(ackTimer);

      if (it.intent === "confirm") return await confirm();
      if (it.intent === "cancel") return await cancel();
      if (it.intent === "need_info" || it.intent === "chat") {
        if (streaming && sp && it.reply) {
          add("guardian", it.reply);
          return await sp.finish();
        }
        return await speak(it.reply || "Tell me the job and the budget. For example: I need data cleaning, budget 5000.");
      }

      const before = pendingRef.current;
      const merged: Pending = {
        kind: it.intent === "add_helper" ? "helper" : (before?.kind ?? "root"),
        task: it.task ?? before?.task,
        category: it.category ?? before?.category,
        budget: it.budget ?? before?.budget,
        parentName: it.parentName ?? before?.parentName,
        ttlHours: it.ttlHours ?? before?.ttlHours,
        mode: it.mode ?? before?.mode,
        priority: it.priority ?? before?.priority,
      };
      pendingRef.current = merged;

      if (!merged.task) return await speak("What job should this agent do?");
      if (!merged.budget) return await speak("What budget should I give it?");
      // No extra questions: the agent works on its own unless the owner said "ask me before every purchase".

      let parent: Agent | undefined;
      if (merged.kind === "helper") {
        const named = merged.parentName?.toLowerCase();
        parent = live.find((a) => a.name.toLowerCase() === named) ?? [...live].reverse()[0];
        if (!parent) {
          pendingRef.current = null;
          return await speak("Create a main agent first, then I can add helpers to it.");
        }
      }
      const draft: Draft = {
        task: merged.task,
        category: parent ? parent.category : (merged.category ?? guessCategory(merged.task) ?? "GENERAL"),
        budget: merged.budget,
        parentId: parent?.id ?? null,
        ttlHours: merged.ttlHours ?? 24,
        mode: merged.mode ?? "autonomous",
      };
      const problem = validateDraft(agentsRef.current, draft);
      if (problem) {
        // Keep the job so the owner can just say a different number.
        pendingRef.current = { ...merged, budget: undefined };
        return await speak(problem);
      }
      const name = nextName(agentsRef.current);
      pendingRef.current = null;
      setProposal({ draft, name, parentName: parent?.name ?? null, priority: merged.priority });
      await speak(
        `I can create ${name}${parent ? ` as a helper under ${parent.name}` : ""} for ${draft.task}, with ${money(draft.budget)} ${CURRENCY}, in ${draft.mode === "ask_owner" ? "ask-owner" : "autonomous"} mode${merged.priority ? `, ${merged.priority} first` : ""}, lasting ${ttlLabel(draft.ttlHours)}. Say yes to confirm, then sign with your wallet.`
      );
    } catch {
      await speak("Something went wrong. Please try again.");
    } finally {
      busy.current = false;
      setStatus("idle");
    }
  };

  const toggleMic = async () => {
    if (status === "listening") {
      const r = rec.current;
      rec.current = null;
      if (!r) return;
      setStatus("thinking");
      try {
        const text = await transcribe(await r.stop());
        if (!text) {
          setStatus("idle");
          return add("guardian", "I did not catch anything. Tap the mic and try again.");
        }
        await run(text);
      } catch (e) {
        setStatus("idle");
        add("guardian", e instanceof Error ? e.message : "I could not hear that. Try again, or type it.");
      }
      return;
    }
    if (status === "speaking") return stopSpeaking(); // tap once to skip what is being said
    if (busy.current || status !== "idle") return;
    stopSpeaking();
    if (!micSupported()) return add("guardian", "This browser cannot record. Type your request below.");
    try {
      rec.current = await startRecording();
      setStatus("listening");
    } catch {
      add("guardian", "I could not use the microphone. Allow it in the address bar, or type below.");
    }
  };

  const onType = (e: FormEvent) => {
    e.preventDefault();
    const t = typed;
    setTyped("");
    void run(t);
  };

  const listening = status === "listening";
  const parentOf = proposal?.draft.parentId ? find(agents, proposal.draft.parentId) : null;

  return (
    <section aria-label="Voice agent" className="sketch-card grid gap-6 bg-paper-raised p-5 sm:p-8 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-10">
      <div className="flex min-w-0 flex-col justify-center gap-6 lg:border-r-2 lg:border-line-strong lg:pr-10">
      <div className="flex items-start gap-4">
        <GuardianBot className="pointer-events-none aspect-[560/720] h-36 shrink-0" />
        <div>
          <h2 className="font-display text-3xl leading-tight font-semibold tracking-[-0.035em] text-ink">Talk to your Guardian</h2>
          <p className="mt-2 text-base text-ink-soft">Say the job and the budget. I will set the agent up.</p>
          <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.72rem] text-ink">
            <li>1 · Talk</li>
            <li>2 · Check</li>
            <li>3 · Say yes</li>
          </ol>
        </div>
      </div>

      <div className="flex flex-col items-center">
        <button
          type="button"
          data-guide="voice-mic"
          onClick={toggleMic}
          aria-pressed={listening}
          aria-label={listening ? "Stop and send" : status === "speaking" ? "Skip speech" : "Start talking"}
          disabled={status === "thinking"}
          className="relative grid h-28 w-28 place-items-center rounded-full border-[3px] border-ink bg-verified text-paper shadow-[5px_5px_0_0_var(--ink)] transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-[2px_2px_0_0_var(--ink)] disabled:opacity-60"
        >
          {listening && <span aria-hidden="true" className="mic-ring absolute inset-0 rounded-full border-[3px] border-verified" />}
          {listening ? (
            <span aria-hidden="true" className="flex h-8 items-center gap-1">
              {[0, 0.15, 0.3, 0.45].map((d) => (
                <span key={d} className="mic-bar h-full w-1.5 bg-paper" style={{ animationDelay: `${d}s` }} />
              ))}
            </span>
          ) : (
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
            </svg>
          )}
        </button>
        <p aria-live="polite" className="mt-3 font-mono text-xs text-ink-soft">
          {STATUS_TEXT[status]}
        </p>
      </div>
      </div>

      <div className="flex min-w-0 flex-col justify-center">

      {log.length > 0 && (
        <ul
          ref={logListRef}
          aria-label="Conversation"
          data-lenis-prevent
          className={`mt-5 space-y-2 overflow-y-auto overscroll-contain pr-1 text-sm ${proposal ? "max-h-36" : "max-h-52"}`}
        >
          {log.map((l, i) => (
            <li key={i} className={l.who === "you" ? "flex justify-end" : "flex"}>
              <span
                className={`max-w-[88%] border-2 px-3 py-2 ${
                  l.who === "you" ? "border-ink bg-ink text-paper" : "border-ink bg-paper text-ink"
                }`}
              >
                {l.text}
              </span>
            </li>
          ))}
        </ul>
      )}

      {proposal && (
        <div ref={proposalBoxRef} className="mt-5 border-[3px] border-ink bg-[#e3f4ec] p-4">
          <p className="font-mono text-[0.7rem] text-ink-soft uppercase">2 · Check this</p>
          <p className="mt-1 font-display text-lg font-semibold text-ink">
            {proposal.name}
            {proposal.parentName ? ` · helper for ${proposal.parentName}` : ""}
          </p>
          <dl className="mt-2 space-y-1 text-sm text-ink">
            <div className="flex justify-between gap-4"><dt className="text-ink-soft">Job</dt><dd className="text-right">{proposal.draft.task}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-soft">Category</dt><dd>{categoryLabel(parentOf ? parentOf.category : proposal.draft.category)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-soft">Budget</dt><dd className="font-mono">{money(proposal.draft.budget)} {CURRENCY}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-soft">Mode</dt><dd>{proposal.draft.mode === "ask_owner" ? "Ask owner first" : "Autonomous (within limits)"}</dd></div>
            {proposal.priority && <div className="flex justify-between gap-4"><dt className="text-ink-soft">Priority</dt><dd className="capitalize">{proposal.priority}</dd></div>}
            <div className="flex justify-between gap-4"><dt className="text-ink-soft">Lasts</dt><dd>{ttlLabel(proposal.draft.ttlHours)}</dd></div>
          </dl>
          <div className="mt-4 flex gap-3">
            <button type="button" onClick={confirmByButton} className="flex-1 border-2 border-ink bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-authority">
              3 · Yes, create it
            </button>
            <button type="button" onClick={() => void cancel(false)} className="border-2 border-ink bg-paper-raised px-4 py-2.5 text-sm font-medium text-ink hover:bg-paper">
              No
            </button>
          </div>
        </div>
      )}

      {log.length === 0 && (
        <div>
          <p className="font-mono text-[0.75rem] text-ink-soft uppercase">Try saying</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <li key={ex}>
                <button type="button" onClick={() => void run(ex)} className="border-2 border-dashed border-line-strong px-3.5 py-2 text-left text-sm text-ink hover:border-ink">
                  “{ex}”
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={onType} className="mt-5 flex gap-2">
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Or type it here"
          maxLength={500}
          aria-label="Type your request"
          data-guide="voice-type"
          className="min-w-0 flex-1 border-2 border-ink bg-paper-raised px-4 py-3.5 text-base text-ink placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified"
        />
        <button type="submit" disabled={!typed.trim()} className="border-2 border-ink bg-ink px-4 text-sm font-medium text-paper disabled:opacity-40">
          Send
        </button>
      </form>

      <div className="mt-4 flex items-center justify-between gap-3 text-xs text-ink-soft">
        <p>Your voice is sent to speech services (Gnani, OpenAI) to be understood. Nothing is signed or paid yet.</p>
        <button
          type="button"
          onClick={() => {
            const next = !muted;
            setMuted(next);
            stopSpeaking();
            try {
              localStorage.setItem("pp_sound", next ? "off" : "on");
            } catch {
              /* preference just will not persist */
            }
          }}
          className="shrink-0 underline"
        >
          {muted ? "Sound off" : "Sound on"}
        </button>
      </div>
      </div>
    </section>
  );
}
