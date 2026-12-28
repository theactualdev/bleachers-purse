import assert from "node:assert/strict";
import { test } from "node:test";
import { isAccountAddress, readRegistration, registrationLink } from "./registration.ts";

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
