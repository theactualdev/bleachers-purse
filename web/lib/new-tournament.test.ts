import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDraft, isBleachersLink, type Draft } from "./new-tournament.ts";

const NOW = Date.parse("2026-12-29T12:00:00Z") / 1000;
const ORGANISER = "GDRWMSJ5SU6ZW4CYRABJPKBIL7XZTEEIEJ5MG5ERGOJJQ3HNKR3EAGU6";
const REFEREE = "GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO4GUHA6CF7UKQ4MMV24WQ4N";

const draft = (change: Partial<Draft> = {}): Draft => ({
  name: " Harbour Cup ",
  link: "",
  prize: "100",
  firstShare: "70",
  referee: REFEREE,
  resultDue: "2026-12-31T12:00:00Z",
  objectionSecs: "86400",
  ...change,
});

const errorFor = (change: Partial<Draft>) => checkDraft(draft(change), ORGANISER, NOW).errors;

test("a complete draft becomes what the contract takes", () => {
  const { errors, details } = checkDraft(draft(), ORGANISER, NOW);
  assert.deepEqual(errors, {});
  assert.deepEqual(details, {
    name: "Harbour Cup",
    link: "",
    referee: REFEREE,
    amount: 1_000_000_000n,
    first_bps: 7_000,
    result_due: BigInt(NOW + 2 * 86_400),
    objection_secs: 86_400n,
  });
});

test("each winner has to get at least 10 XLM", () => {
  assert.deepEqual(errorFor({ prize: "33.4" }), {});
  assert.match(errorFor({ prize: "33" }).prize!, /gives someone 9.9/);
  assert.deepEqual(errorFor({ prize: "10", firstShare: "100" }), {});
  assert.ok(errorFor({ prize: "9.9999999", firstShare: "100" }).prize);
  for (const prize of ["", "0", "ten"]) assert.ok(errorFor({ prize }).prize, prize);
});

test("the referee is a different, well-formed address", () => {
  assert.match(errorFor({ referee: ORGANISER }).referee!, /someone else/);
  assert.match(errorFor({ referee: "GABC" }).referee!, /56 characters/);
});

test("the result is due in the future, within 60 days", () => {
  assert.ok(errorFor({ resultDue: "" }).resultDue);
  assert.ok(errorFor({ resultDue: "2026-12-29T12:00:00Z" }).resultDue);
  assert.deepEqual(errorFor({ resultDue: "2027-02-27T12:00:00Z" }), {});
  assert.ok(errorFor({ resultDue: "2027-02-27T12:00:01Z" }).resultDue);
});

test("only links to Bleachers are accepted", () => {
  assert.equal(isBleachersLink("https://bleacherss.vercel.app/c/1"), true);
  for (const link of [
    "http://bleacherss.vercel.app",
    "https://bleacherss.vercel.app.evil.test",
    "https://evil.test/bleacherss.vercel.app",
    "javascript:alert(1)//bleacherss.vercel.app",
    "bleacherss.vercel.app",
  ]) {
    assert.equal(isBleachersLink(link), false, link);
    assert.ok(errorFor({ link }).link, link);
  }
});
