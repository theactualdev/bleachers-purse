import assert from "node:assert/strict";
import { generateKeyPairSync, sign, verify } from "node:crypto";
import { test } from "node:test";
import { p256 } from "@noble/curves/p256";
import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { accountAddressFor, countCalls, encodeAssertion, fromBase64Url, publicKeyIn, toBase64Url } from "./webauthn.ts";

const TESTNET = "Test SDF Network ; September 2015";
/** The kit's shared deployer, which every address is worked out from. It has no power over accounts. */
const DEPLOYER = "GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO4GUHA6CF7UKQ4MMV24WQ4N";

test("bytes survive base64url in both directions", () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
  assert.deepEqual(fromBase64Url(toBase64Url(bytes)), bytes);
  assert.equal(toBase64Url(Uint8Array.of(251, 255)), "-_8");
});

test("a passkey's ID leads to the account it has on testnet", () => {
  const credentialId = toBase64Url(Buffer.from("32d8c01d78b9f12393b921e0480b39174a138bdd", "hex"));
  assert.equal(
    accountAddressFor(credentialId, DEPLOYER, TESTNET),
    "CDTK57Y5S7GSB426FDMIIBVGVOBAJPVGWFV7VRWZ4ALAR5PFAK63GJEA",
  );
});

test("the public key is only taken from the account of the same passkey", () => {
  const publicKey = new Uint8Array(65).fill(4);
  const keyData = Uint8Array.of(...publicKey, 1, 2, 3);
  assert.deepEqual(publicKeyIn(keyData, toBase64Url(Uint8Array.of(1, 2, 3))), publicKey);
  assert.equal(publicKeyIn(keyData, toBase64Url(Uint8Array.of(1, 2, 4))), undefined);
});

test("both forms of a signature become the lower one, and still verify", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const authenticatorData = new Uint8Array(37).fill(1);
  const clientDataJSON = new TextEncoder().encode("{}");
  const forms = new Set<boolean>();
  for (let i = 0; forms.size < 2 && i < 200; i++) {
    const signature = sign("sha256", clientDataJSON, privateKey);
    const wasHigh = p256.Signature.fromDER(signature).hasHighS();
    if (forms.has(wasHigh)) continue;
    forms.add(wasHigh);
    const encoded = encodeAssertion({ authenticatorData, clientDataJSON, signature });
    const fields = scValToNative(xdr.ScVal.fromXdr(encoded));
    assert.deepEqual(Object.keys(fields), ["authenticator_data", "client_data", "signature"]);
    assert.equal(fields.signature.length, 64);
    assert.equal(p256.Signature.fromCompact(fields.signature).hasHighS(), false);
    const key = { key: publicKey, dsaEncoding: "ieee-p1363" } as const;
    assert.ok(verify("sha256", clientDataJSON, key, fields.signature));
  }
  assert.equal(forms.size, 2);
});

test("a passkey approves every contract call inside one permission", () => {
  const transfer = { subInvocations: [] };
  assert.equal(countCalls(transfer), 1);
  // Locking a prize calls the purse, which moves the organiser's XLM.
  assert.equal(countCalls({ subInvocations: [transfer] }), 2);
  assert.equal(countCalls({ subInvocations: [{ subInvocations: [transfer] }, transfer] }), 4);
});
