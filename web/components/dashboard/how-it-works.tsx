import { isLive, money, type Agent } from "@/lib/agents";

const FLOW = [
  ["🧑", "You", "Say the work and the most you can pay. Approve once."],
  ["🤖", "Your agent", "Looks through sellers and keeps the best three."],
  ["💬", "Bargaining", "Talks price with all three, never above your limit."],
  ["🛡️", "Safety check", "Fixed rules say yes or no. The AI cannot override them."],
  ["🔒", "Held money", "Your money is locked, not yet with the seller."],
  ["📦", "Work", "The seller gets your file and sends back the result."],
  ["✅", "Payment", "Released when the work passes its checks, or when you say so."],
  ["🔗", "Proof", "Every step is chained to the one before, so history cannot be edited quietly."],
] as const;

/** The technical picture, drawn: the path of one job and the tree of agents working for this shop. */
export function HowItWorks({ agents, now }: { agents: Agent[]; now: number }) {
  const roots = agents.filter((a) => !a.parentId && isLive(a, now)).slice(-4);
  const node = (a: Agent) => {
    const kids = agents.filter((k) => k.parentId === a.id);
    return (
      <li key={a.id} className="min-w-0">
        <div className="inline-block border-2 border-ink bg-paper px-3 py-2 text-sm text-ink">
          <p className="font-semibold">🤖 {a.name}</p>
          <p className="text-xs text-ink-soft">limit ₹{money(a.budget)} · spent ₹{money(a.spent ?? 0)} · {a.capsule ? "approved" : "not approved yet"}</p>
        </div>
        {kids.length > 0 && <ul className="mt-2 ml-5 space-y-2 border-l-2 border-ink pl-4">{kids.map(node)}</ul>}
      </li>
    );
  };
  return (
    <div className="space-y-5">
      <section aria-label="Path of one job" className="border-2 border-ink bg-paper-raised p-4">
        <h3 className="font-display text-lg font-semibold text-ink">What happens to one job</h3>
        <ol className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          {FLOW.map(([icon, title, text], i) => (
            <li key={title} className="relative border-2 border-ink bg-paper p-3">
              <p aria-hidden="true" className="text-2xl">{icon}</p>
              <p className="mt-1 text-sm font-semibold text-ink">{i + 1}. {title}</p>
              <p className="mt-1 text-xs text-ink-soft">{text}</p>
              {i < FLOW.length - 1 && <span aria-hidden="true" className="absolute top-1/2 -right-5 hidden -translate-y-1/2 text-lg text-ink lg:block">{i % 4 === 3 ? "" : "→"}</span>}
            </li>
          ))}
        </ol>
      </section>
      <section aria-label="Your agents" className="border-2 border-ink bg-paper-raised p-4">
        <h3 className="font-display text-lg font-semibold text-ink">Your agent tree</h3>
        {roots.length ? <ul className="mt-3 space-y-3">{roots.map(node)}</ul> : <p className="mt-2 text-sm text-ink-soft">No agent yet. Ask for some work and one appears here.</p>}
      </section>
    </div>
  );
}
