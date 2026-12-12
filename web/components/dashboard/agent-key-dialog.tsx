"use client";

import { useEffect, useState } from "react";
import type { Agent } from "@/lib/agents";

/** Shows an agent's API key once, with the three calls an outside agent program needs. */
export function AgentKeyDialog({ agent, apiKey, onClose }: { agent: Agent; apiKey: string; onClose: () => void }) {
  const [origin, setOrigin] = useState("https://your-proofpay-site");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setOrigin(window.location.origin), 0);
    return () => window.clearTimeout(t);
  }, []);
  const snippet = `export KEY=${apiKey}

# what may I spend?
curl -H "Authorization: Bearer $KEY" ${origin}/api/agent/v1/me
# what can I buy?
curl -H "Authorization: Bearer $KEY" ${origin}/api/agent/v1/services
# buy one (the Guardian checks it)
curl -X POST -H "Authorization: Bearer $KEY" -H "content-type: application/json" \\
  -d '{"serviceId":"<id from above>","reason":"cheapest that fits"}' ${origin}/api/agent/v1/orders`;
  return (
    <div role="dialog" aria-modal="true" aria-label="Agent API key" className="fixed inset-0 z-[95] grid place-items-center bg-ink/50 px-4">
      <div className="sketch-card max-h-[90vh] w-full max-w-2xl overflow-y-auto bg-paper-raised p-6" data-lenis-prevent>
        <p className="font-mono text-[0.7rem] text-verified uppercase">Connect your own agent</p>
        <h2 className="mt-1 font-display text-2xl font-semibold text-ink">API key for {agent.name}</h2>
        <p className="mt-2 text-sm text-ink-soft">
          Any agent program (LangChain, a script, anything that can send HTTP) can use this key to act as <strong>{agent.name}</strong> only, inside the limits you signed. It cannot lock or release money. Shown once. Making a new key replaces this one.
        </p>
        <pre className="mt-4 overflow-x-auto border-2 border-ink bg-paper p-3 font-mono text-[0.72rem] leading-relaxed text-ink">{snippet}</pre>
        <div className="mt-4 flex gap-3">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(snippet).then(() => setCopied(true));
            }}
            className="border-2 border-ink bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-authority"
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <button type="button" onClick={onClose} className="border-2 border-ink bg-paper-raised px-4 py-2 text-sm font-medium text-ink hover:bg-paper">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
