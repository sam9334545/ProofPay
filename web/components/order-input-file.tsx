"use client";

import type { Order } from "@/lib/market";

/** Inputs the buyer's agent handed over with this order (text file, links, and/or brief). Shown only to the order's two parties. */
export function OrderInputFile({ order, who }: { order: Order; who: "vendor" | "owner" }) {
  const f = order.input;
  if (!f) return null;
  const hasFile = !!(f.name && f.text);
  const links = f.links ?? [];
  const brief = f.brief?.trim() ?? "";
  if (!hasFile && !links.length && !brief) return null;

  const save = () => {
    if (!f.text || !f.name) return;
    const url = URL.createObjectURL(new Blob([f.text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name.replace(/[^\w.-]/g, "_");
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-2.5 border-2 border-ink bg-[#fff8e6] p-3" aria-label={who === "vendor" ? "The buyer's file" : "The file you sent"}>
      <h3 className="font-mono text-[0.7rem] text-ink-soft uppercase">
        {who === "vendor" ? "The buyer's inputs for you" : "Inputs your agent sent"}
      </h3>
      {brief && (
        <p className="border border-line-strong bg-paper p-2 text-xs whitespace-pre-wrap text-ink">
          <strong className="font-mono text-[0.65rem] uppercase text-ink-soft">Brief: </strong>
          {brief}
        </p>
      )}
      {links.length > 0 && (
        <ul className="space-y-1 text-xs">
          {links.map((href) => (
            <li key={href}>
              <a href={href} target="_blank" rel="noopener noreferrer" className="font-mono text-authority underline break-all">
                {href}
              </a>
            </li>
          ))}
        </ul>
      )}
      {hasFile && (
        <>
          <p className="text-sm text-ink">
            {f.name} · {Math.ceil((f.size ?? f.text!.length) / 1000)} KB{f.sha256 ? ` · #${f.sha256.slice(0, 12)}` : ""}
          </p>
          <pre className="mt-1 max-h-40 overflow-auto border border-line-strong bg-paper p-2 font-mono text-[0.7rem] whitespace-pre-wrap text-ink">
            {f.text!.slice(0, 1500)}
            {f.text!.length > 1500 ? "\n…" : ""}
          </pre>
          <button type="button" onClick={save} className="mt-1 border-2 border-ink bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink hover:text-paper">
            Download the file
          </button>
        </>
      )}
    </section>
  );
}
