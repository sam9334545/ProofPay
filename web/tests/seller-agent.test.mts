import assert from "node:assert/strict";
import test from "node:test";
import { NORMAL_RULES, cleanRules, sellerStance } from "../lib/seller-agent.ts";

test("the seller's agent never goes below the lowest price or above the asking price", () => {
  for (const stock of ["high", "normal", "low"] as const)
    for (const busy of ["free", "normal", "busy"] as const)
      for (const hold of [-5, 0, 0.5, 1, 9]) {
        const s = sellerStance(1000, 800, { stock, busy, bulkFrom: 10 }, 100, { hold, why: "" });
        assert.ok(s.floor >= 800 && s.floor <= 1000, `${stock}/${busy}/${hold}: ${s.floor}`);
        assert.ok(!/\d/.test(s.pitch), "the pitch carries no private number");
      }
});

test("business situation and the AI half both move the price", () => {
  const eager = sellerStance(1000, 800, { stock: "high", busy: "free", bulkFrom: 0 });
  const firm = sellerStance(1000, 800, { stock: "low", busy: "busy", bulkFrom: 0 });
  assert.ok(eager.floor < firm.floor);
  const blended = sellerStance(1000, 800, NORMAL_RULES, 1, { hold: 0.9, why: "Demand is strong" });
  assert.ok(blended.floor > sellerStance(1000, 800, NORMAL_RULES).floor && blended.judged);
  assert.equal(cleanRules({ stock: "huge", busy: 3, bulkFrom: -2 }).bulkFrom, 0);
});
