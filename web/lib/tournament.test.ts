import assert from "node:assert/strict";
import { test } from "node:test";
import {
  explain,
  formatXlm,
  isValidName,
  movesFor,
  parseXlm,
  roleOf,
  shares,
  type State,
  type Tournament,
} from "./tournament.ts";

const NOW = 1_000_000;
const DAY = 86_400;

function tournament(change: Partial<Tournament> = {}): Tournament {
  return {
    id: 1,
    name: "Harbour Cup",
    link: "",
    organiser: "ORGANISER",
    referee: "REFEREE",
    amount: 1_000_000_000n,
    firstBps: 7_000,
    resultDue: NOW + DAY,
    objectionSecs: 3_600,
    settlesAt: 0,
    state: "Open",
    firstSigned: false,
    secondSigned: false,
    firstPaid: false,
    secondPaid: false,
    refundsEnded: false,
    teams: ["A", "B", "C"].map((name) => ({ name, captainName: name, captain: `CAPTAIN_${name}` })),
    listHash: "",
    ...change,
  };
}

const posted = { state: "Posted" as State, first: 0, second: 1, settlesAt: NOW + 60 };

test("shares always add up, and second rounds down", () => {
  assert.deepEqual(shares(1_000_000_000n, 7_000), { first: 700_000_000n, second: 300_000_000n });
  assert.deepEqual(shares(100_000_001n, 5_000), { first: 50_000_001n, second: 50_000_000n });
  assert.deepEqual(shares(5n, 10_000), { first: 5n, second: 0n });
});

test("amounts of XLM are read exactly", () => {
  assert.equal(parseXlm("100"), 1_000_000_000n);
  assert.equal(parseXlm(" 0.0000001 "), 1n);
  assert.equal(parseXlm("12.5"), 125_000_000n);
  for (const wrong of ["", "-1", "1e3", "1.12345678", "1,000", "ten"]) {
    assert.equal(parseXlm(wrong), undefined, wrong);
  }
  assert.equal(formatXlm(12_345_000_000n), "1,234.5");
  assert.equal(formatXlm(0n), "0");
});

test("names are limited by bytes, as in the contract", () => {
  assert.equal(isValidName(""), false);
  assert.equal(isValidName("x".repeat(64)), true);
  assert.equal(isValidName("ọ".repeat(21)), true);
  assert.equal(isValidName("ọ".repeat(22)), false);
});

test("each address has one role", () => {
  const roles = ["ORGANISER", "REFEREE", "CAPTAIN_B", "SOMEONE", undefined];
  assert.deepEqual(
    roles.map((address) => roleOf(tournament(), address)),
    ["organiser", "referee", "captain", "visitor", "visitor"],
  );
});

test("before the start, the organiser can start or cancel and the referee can check in", () => {
  assert.deepEqual(movesFor(tournament(), "ORGANISER", NOW), ["start", "cancel"]);
  assert.deepEqual(movesFor(tournament(), "REFEREE", NOW), ["checkIn"]);
  assert.deepEqual(movesFor(tournament(), "CAPTAIN_A", NOW), []);
  const oneTeam = tournament({ teams: tournament().teams.slice(0, 1) });
  assert.deepEqual(movesFor(oneTeam, "ORGANISER", NOW), ["cancel"]);
  assert.deepEqual(movesFor(tournament(), "ORGANISER", NOW + DAY), ["cancel"]);
});

test("after the start, the organiser can do nothing until the result is overdue", () => {
  const started = tournament({ state: "Started" });
  assert.deepEqual(movesFor(started, "ORGANISER", NOW + DAY - 1), []);
  assert.deepEqual(movesFor(started, "ORGANISER", NOW + DAY), ["refund"]);
  assert.deepEqual(movesFor({ ...started, refundsEnded: true }, "ORGANISER", NOW + DAY), []);
  assert.deepEqual(movesFor(started, "REFEREE", NOW), ["postResult"]);
});

test("only the two finalists can sign, once each", () => {
  const waiting = tournament(posted);
  assert.deepEqual(movesFor(waiting, "CAPTAIN_A", NOW), ["sign", "objectToResult"]);
  assert.deepEqual(movesFor(waiting, "CAPTAIN_C", NOW), ["objectToResult"]);
  assert.deepEqual(movesFor({ ...waiting, firstSigned: true }, "CAPTAIN_A", NOW), ["objectToResult"]);
  assert.deepEqual(movesFor(waiting, "SOMEONE", NOW), []);
});

test("objecting stops and settling starts at the same second", () => {
  const waiting = tournament(posted);
  assert.deepEqual(movesFor(waiting, "CAPTAIN_C", NOW + 59), ["objectToResult"]);
  assert.deepEqual(movesFor(waiting, "CAPTAIN_C", NOW + 60), ["settle"]);
  assert.deepEqual(movesFor(waiting, "SOMEONE", NOW + 60), ["settle"]);
  assert.deepEqual(movesFor(waiting, undefined, NOW + 60), []);
});

test("after an objection only the referee can act", () => {
  const frozen = tournament({ ...posted, state: "Frozen", settlesAt: 0 });
  assert.deepEqual(movesFor(frozen, "REFEREE", NOW), ["rule"]);
  for (const other of ["ORGANISER", "CAPTAIN_A", "CAPTAIN_C", "SOMEONE"]) {
    assert.deepEqual(movesFor(frozen, other, NOW), []);
  }
});

test("captains, not the organiser, can stop a refund, and the referee can still post", () => {
  const refund = tournament({ state: "RefundPending", settlesAt: NOW + DAY });
  assert.deepEqual(movesFor(refund, "CAPTAIN_C", NOW), ["objectToRefund"]);
  assert.deepEqual(movesFor(refund, "ORGANISER", NOW), []);
  assert.deepEqual(movesFor(refund, "REFEREE", NOW), ["postResult"]);
});

test("a refused payment can be retried by anyone", () => {
  assert.deepEqual(movesFor(tournament({ state: "PaymentDue" }), "SOMEONE", NOW), ["settle"]);
});

test("nothing can be done once it's finished", () => {
  for (const state of ["Paid", "Refunded", "Cancelled"] as const) {
    for (const person of ["ORGANISER", "REFEREE", "CAPTAIN_A", "SOMEONE"]) {
      assert.deepEqual(movesFor(tournament({ ...posted, state }), person, NOW + DAY), []);
    }
  }
});

test("teams are told not to play until it has started", () => {
  assert.match(explain(tournament(), NOW).meaning, /don’t play yet/);
  assert.match(explain(tournament({ state: "Started" }), NOW).meaning, /can’t take it back/);
});
