// The byte formats between a browser's passkeys and OpenZeppelin's account contracts.
import { p256 } from "@noble/curves/p256";
import { Address, hash, StrKey, xdr } from "@stellar/stellar-sdk";

export const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));

/**
 * The address of the account made for a passkey. It follows from the passkey's ID alone, so someone
 * with a new phone, or a cleared browser, can always get back to theirs.
 */
export function accountAddressFor(credentialId: string, deployer: string, networkPassphrase: string): string {
  const source = new xdr.ContractIdPreimageFromAddress({
    address: Address.fromString(deployer).toScAddress(),
    salt: hash(fromBase64Url(credentialId)),
  });
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(new TextEncoder().encode(networkPassphrase)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(source),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXdr()));
}

interface ContractCall {
  subInvocations: readonly ContractCall[];
}

/** How many contract calls one permission covers: the call itself, and every call it makes for you. */
export function countCalls({ subInvocations }: ContractCall): number {
  return subInvocations.reduce((total, call) => total + countCalls(call), 1);
}

const PUBLIC_KEY_BYTES = 65;

/**
 * An account keeps its passkey's public key and ID in one piece. This takes out the public key, if
 * the ID is the expected one.
 */
export function publicKeyIn(keyData: Uint8Array, credentialId: string): Uint8Array | undefined {
  if (toBase64Url(keyData.slice(PUBLIC_KEY_BYTES)) !== credentialId) return undefined;
  return keyData.slice(0, PUBLIC_KEY_BYTES);
}

export interface Assertion {
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  signature: Uint8Array;
}

/** A passkey's answer in the form the verifier contract reads. */
export function encodeAssertion({ authenticatorData, clientDataJSON, signature }: Assertion): Uint8Array {
  // Phones answer with either of two equally valid signatures. The network only takes the lower one.
  const compact = p256.Signature.fromDER(signature).normalizeS().toCompactRawBytes();
  const field = (name: string, bytes: Uint8Array) =>
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: xdr.ScVal.scvBytes(bytes) });
  return xdr.ScVal.scvMap([
    field("authenticator_data", authenticatorData),
    field("client_data", clientDataJSON),
    field("signature", compact),
  ]).toXdr();
}
