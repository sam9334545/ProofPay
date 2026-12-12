// A tiny outside agent: it reads its limits, browses the marketplace, picks the best listing and proposes a purchase.
// Usage: PROOFPAY_URL=http://localhost:3000 PROOFPAY_KEY=pp_agent_... node examples/agent-buyer.mjs
const base = process.env.PROOFPAY_URL ?? "http://localhost:3000";
const key = process.env.PROOFPAY_KEY;
if (!key) throw new Error("Set PROOFPAY_KEY to the agent key from the dashboard (Agent API key).");
const call = async (path, body) => {
  const r = await fetch(base + path, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${j.error}`);
  return j;
};

const me = await call("/api/agent/v1/me");
console.log(`I am ${me.name}. Mission: ${me.mission}. Free budget: ${me.freeBudget}`);
const { services } = await call("/api/agent/v1/services");
if (!services.length) throw new Error("Nothing in the marketplace fits my job and budget.");
// Your own logic goes here. This one takes the best match, then the cheaper one.
const best = [...services].sort((a, b) => b.score - a.score || a.price - b.price)[0];
console.log(`Choosing: ${best.title} by ${best.vendorName} at ${best.price}`);
const order = await call("/api/agent/v1/orders", { serviceId: best.id, reason: `best match for "${me.mission}"` });
console.log(`Guardian says ${order.decision} (${order.status}). ${order.reasons?.[0] ?? ""}`);
