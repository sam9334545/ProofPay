import assert from "node:assert/strict";
import test from "node:test";
import { dealRisk, reminderLetter } from "../lib/solve.ts";

test("the reminder letter states the bill, the interest and the total", () => {
  const letter = reminderLetter({ seller: "Sharma Traders", buyer: "Acme", amount: 100000, daysLate: 30 });
  assert.match(letter, /Rs 1,00,000/);
  assert.match(letter, /Rs 1,563/);
  assert.match(letter, /Rs 1,01,563/);
});

test("the deal check stops on serious signs and stays calm with none", () => {
  assert.equal(dealRisk([]).level, "low");
  assert.equal(dealRisk(["rush"]).level, "careful");
  assert.equal(dealRisk(["advance", "account"]).level, "stop");
});
