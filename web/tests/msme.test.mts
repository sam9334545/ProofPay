import assert from "node:assert/strict";
import test from "node:test";
import { lateInterest } from "../lib/msme.ts";

test("late-payment interest is three times the bank rate, compounded monthly", () => {
  assert.equal(lateInterest(100000, 0), 0);
  assert.equal(lateInterest(100000, 30), 1563); // 18.75% a year, one month
  assert.ok(lateInterest(100000, 360) > 100000 * 0.1875, "compounding beats simple interest");
});
