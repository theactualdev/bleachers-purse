import assert from "node:assert/strict";
import { test } from "node:test";
import { ledgerNow } from "./ledger-time.ts";

test("nothing is offered before the contract's clock, which runs behind ours, has reached it", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000_000 });
  assert.equal(ledgerNow(), 1_000_000 - 10);
});
