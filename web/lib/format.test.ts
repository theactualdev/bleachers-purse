import assert from "node:assert/strict";
import { test } from "node:test";
import { describeDuration, shortAddress, timeLeft } from "./format.ts";

test("durations use the unit people would say", () => {
  assert.equal(describeDuration(60), "1 minute");
  assert.equal(describeDuration(3_600), "1 hour");
  assert.equal(describeDuration(86_400), "24 hours");
  assert.equal(describeDuration(7 * 86_400), "7 days");
  assert.equal(describeDuration(90), "90 seconds");
});

test("time left counts down to the second at the end", () => {
  assert.equal(timeLeft(59), "59 seconds");
  assert.equal(timeLeft(1), "1 second");
  assert.equal(timeLeft(0), "no time");
  assert.equal(timeLeft(3_600), "60 minutes");
  assert.equal(timeLeft(86_400), "24 hours");
  assert.equal(timeLeft(3 * 86_400), "3 days");
});

test("addresses keep both ends", () => {
  assert.equal(shortAddress("GABCDEFGWXYZ"), "GABC…WXYZ");
});
