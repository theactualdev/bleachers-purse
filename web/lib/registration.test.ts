import assert from "node:assert/strict";
import { test } from "node:test";
import { isAccountAddress, readRegistration, readScan, registrationLink } from "./registration.ts";

const captain = "GDRWMSJ5SU6ZW4CYRABJPKBIL7XZTEEIEJ5MG5ERGOJJQ3HNKR3EAGU6";
const page = "https://example.test/t/1/register";

test("a captain's details survive the trip through a QR code", () => {
  const team = { name: "Ọṣun & Sons #1", captainName: "Adébáyọ̀ = 10%", captain };
  const link = registrationLink(`${page}#team=old`, team);
  assert.equal(link.split("#")[0], page);
  assert.deepEqual(readRegistration(new URL(link).hash), team);
});

test("a single mistyped character makes an address wrong", () => {
  assert.equal(isAccountAddress(captain), true);
  assert.equal(isAccountAddress("CDTK57Y5S7GSB426FDMIIBVGVOBAJPVGWFV7VRWZ4ALAR5PFAK63GJEA"), true);
  assert.equal(isAccountAddress(captain.replace("DRW", "DRV")), false);
  assert.equal(isAccountAddress(captain.toLowerCase()), false);
  assert.equal(isAccountAddress(`${captain}A`), false);
});

test("incomplete or made-up details are ignored", () => {
  assert.equal(readRegistration(""), undefined);
  assert.equal(readRegistration(`#team=A&account=${captain}`), undefined);
  assert.equal(readRegistration("#team=A&captain=B&account=not-an-address"), undefined);
});

test("a referee's scan only counts for this tournament's captains", () => {
  const team = { name: "Ọṣun Strikers", captainName: "Adé", captain };
  assert.deepEqual(readScan(registrationLink(page, team), 1), { team });
  assert.match(readScan(registrationLink(page, team), 2).problem!, /another tournament/);
  for (const other of ["https://example.test/t/1", "WIFI:S:pitch;;", "", `${page}#team=A&captain=B&account=nope`]) {
    assert.match(readScan(other, 1).problem!, /isn’t a check-in code/, other);
  }
});
