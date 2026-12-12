"use client";

import type { Order } from "@/lib/market";

/** The file the buyer's agent handed over with this order (text only). Shown to the order's two parties. */
export function OrderInputFile({ order, who }: { order: Order; who: "vendor" | "owner" }) {
  const f = order.input;
  if (!f) return null;
  const save = () => {
    const url = URL.createObjectURL(new Blob([f.text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name.replace(/[^\w.-]/g, "_");
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="border-2 border-ink bg-[#fff8e6] p-3" aria-label={who === "vendor" ? "The buyer's file" : "The file you sent"}>
      <h3 className="font-mono text-[0.7rem] text-ink-soft uppercase">{who === "vendor" ? "The buyer's file for you" : "The file your agent sent"}</h3>
      <p className="mt-1 text-sm text-ink">
        {f.name} · {Math.ceil(f.size / 1000)} KB · #{f.sha256.slice(0, 12)}
      </p>
      <pre className="mt-2 max-h-40 overflow-auto border border-line-strong bg-paper p-2 font-mono text-[0.7rem] whitespace-pre-wrap text-ink">
        {f.text.slice(0, 1500)}
        {f.text.length > 1500 ? "\n…" : ""}
      </pre>
      <button type="button" onClick={save} className="mt-2 border-2 border-ink bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink hover:text-paper">
        Download the file
      </button>
    </section>
  );
}
