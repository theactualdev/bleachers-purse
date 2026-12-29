// Accounts that open with a fingerprint, face or screen lock. Each is a small contract that only
// obeys its passkey, made with Smart Account Kit. The kit is only downloaded once it's needed.
import { contract, Keypair, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { NETWORK_PASSPHRASE, RPC_URL } from "../config";
import { makeCall } from "../purse";
import { getTestXlm, prepare, PurseError, retry, sendFor, server, submit, type Sender } from "../stellar";
import type { Signer } from "./signer";
import {
  accountAddressFor,
  countCalls,
  encodeAssertion,
  fromBase64Url,
  publicKeyIn,
  toBase64Url,
} from "./webauthn";

/** OpenZeppelin's account code (stellar-accounts 0.8.0) and passkey checker, already on testnet. */
const ACCOUNT_CODE = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const PASSKEY_CHECKER = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
/** The account's first rule: its passkey may do anything. We never add another. */
const ONLY_RULE = 0;

const PAYER_KEY = "bleachers-purse:fee-payer";
const DEPLOY_SECONDS = 120;

/** Nothing here is secret. The private key never leaves the person's device or its keychain. */
export interface PasskeyAccount {
  address: string;
  credentialId: string;
  publicKey: string;
}

async function downloadKit() {
  const [kit, bindings] = await Promise.all([
    import("smart-account-kit"),
    import("smart-account-kit-bindings"),
  ]);
  return { ...kit, AccountClient: bindings.Client };
}

let download: ReturnType<typeof downloadKit> | undefined;

/** Call this before someone picks a passkey, because phones only show the prompt right after a tap. */
export function loadPasskeys() {
  download ??= downloadKit().catch(() => {
    download = undefined;
    throw new PurseError("The passkey code didn’t load. Check your connection and try again.");
  });
  return download;
}

async function openKit() {
  if (typeof PublicKeyCredential === "undefined") {
    throw new PurseError(
      "This browser can’t use a fingerprint or face here. If you came from a chat app, open this page in Chrome or Safari.",
    );
  }
  const { SmartAccountKit } = await loadPasskeys();
  return new SmartAccountKit({
    rpcUrl: RPC_URL,
    networkPassphrase: NETWORK_PASSPHRASE,
    accountWasmHash: ACCOUNT_CODE,
    webauthnVerifierAddress: PASSKEY_CHECKER,
    indexerUrl: false,
  });
}

/** Devices say "NotAllowedError" when someone cancels, waits too long or fails the check. */
function passkeyError(error: unknown, refused: string, otherwise: string): Error {
  if (error instanceof PurseError) return error;
  return new PurseError((error as Error)?.name === "NotAllowedError" ? refused : otherwise);
}

/**
 * Passkey accounts can't pay fees, so a throwaway testnet account in this browser does. It has no
 * say over anyone's prize. On the main network this would be a paid fee service instead.
 */
async function feePayer(): Promise<Sender> {
  const saved = localStorage.getItem(PAYER_KEY);
  const keys = saved ? Keypair.fromSecret(saved) : Keypair.random();
  if (!saved) {
    await getTestXlm(keys.publicKey());
    localStorage.setItem(PAYER_KEY, keys.secret());
  }
  const { signTransaction } = contract.basicNodeSigner(keys, NETWORK_PASSPHRASE);
  return { address: keys.publicKey(), signTransaction };
}

/** Puts a new account on the ledger. Its address and passkey are already fixed in `deployment`. */
async function deploy(deployment: { func: string; auth: string[] }, payer: Sender) {
  const operation = Operation.invokeHostFunction({
    func: xdr.HostFunction.fromXdr(deployment.func, "base64"),
    auth: deployment.auth.map((entry) => xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64")),
  });
  const prepared = await retry(async () => {
    const transaction = new TransactionBuilder(await server.getAccount(payer.address), {
      fee: "100",
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(operation)
      .setTimeout(DEPLOY_SECONDS)
      .build();
    return server.prepareTransaction(transaction);
  });
  const { signedTxXdr } = await payer.signTransaction(prepared.toXdr());
  await submit(TransactionBuilder.fromXdr(signedTxXdr, NETWORK_PASSPHRASE));
}

/** Makes a passkey on this device, and an account that only it can sign for. */
export async function createPasskeyAccount(): Promise<PasskeyAccount> {
  try {
    const kit = await openKit();
    // The prompt has to come first, while the tap still counts. This catches up behind it.
    const payer = feePayer();
    payer.catch(() => {});
    const made = await kit.createWallet("Bleachers Purse", "Captain", {
      autoSubmit: false,
      authenticatorSelection: { residentKey: "required" },
    });
    await deploy(made.relayerPayload!, await payer);
    return {
      address: made.contractId,
      credentialId: made.credentialId,
      publicKey: toBase64Url(made.publicKey),
    };
  } catch (error) {
    throw passkeyError(
      error,
      "No account was made, because it wasn’t confirmed on your device.",
      "Your account couldn’t be set up. Check your connection and try again.",
    );
  }
}

/** Gets back to an account made earlier, on this device or on another one that shares its passkeys. */
export async function findPasskeyAccount(): Promise<PasskeyAccount> {
  try {
    const kit = await openKit();
    const { credentialId } = await kit.authenticatePasskey();
    const address = accountAddressFor(credentialId, kit.deployerPublicKey, NETWORK_PASSPHRASE);
    return { address, credentialId, publicKey: toBase64Url(await readPublicKey(address, credentialId)) };
  } catch (error) {
    throw passkeyError(
      error,
      "Nothing was opened, because it wasn’t confirmed on your device.",
      "That didn’t work. Check your connection and try again.",
    );
  }
}

async function readPublicKey(address: string, credentialId: string): Promise<Uint8Array> {
  const { AccountClient } = await loadPasskeys();
  const missing = new PurseError("There’s no account for that passkey. Set up a new one instead.");
  const account = {
    open: (options: Omit<contract.ClientOptions, "contractId">) =>
      new AccountClient({ ...options, contractId: address }),
    explain: () => missing,
  };
  const { result } = await prepare(account, "get_context_rule", { context_rule_id: ONLY_RULE });
  const { signers } = result as { signers: { tag: string; values: readonly [string, Uint8Array?] }[] };
  const keyData = signers.find(({ values }) => values[0] === PASSKEY_CHECKER)?.values[1];
  const publicKey = keyData && publicKeyIn(keyData, credentialId);
  if (!publicKey) throw missing;
  return publicKey;
}

/** Shows the device's own prompt, and gets its signature over `challenge`. */
async function askDevice(challenge: Uint8Array<ArrayBuffer>, credentialId: string) {
  const answer = (await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{ type: "public-key", id: fromBase64Url(credentialId) }],
      userVerification: "required",
    },
  })) as PublicKeyCredential;
  const { authenticatorData, clientDataJSON, signature } = answer.response as AuthenticatorAssertionResponse;
  return encodeAssertion({
    authenticatorData: new Uint8Array(authenticatorData),
    clientDataJSON: new Uint8Array(clientDataJSON),
    signature: new Uint8Array(signature),
  });
}

export function passkeySigner({ address, credentialId, publicKey }: PasskeyAccount): Signer {
  return {
    kind: "passkey",
    name: "Passkey",
    address,
    async send(call, progress) {
      const [kit, payer] = await Promise.all([loadPasskeys(), feePayer()]);
      const signer = kit.createWebAuthnSigner(
        PASSKEY_CHECKER,
        fromBase64Url(publicKey),
        fromBase64Url(credentialId),
      );
      const signAuthDigest = async (digest: Uint8Array) => {
        await progress.nextTap();
        progress.signing();
        try {
          const signature = await askDevice(Uint8Array.from(digest), credentialId);
          progress.sending();
          return Buffer.from(signature);
        } catch (error) {
          throw passkeyError(
            error,
            "Nothing was sent, because it wasn’t confirmed on your device.",
            "Nothing was sent, because your device couldn’t sign it. Try again.",
          );
        }
      };
      const send = sendFor(
        address,
        (permission, untilLedger) =>
          kit.signAuthEntryWithSigners(permission, [{ signer, signAuthDigest }], {
            networkPassphrase: NETWORK_PASSPHRASE,
            authDigestScheme: kit.KNOWN_AUTH_DIGEST_SCHEMES[ACCOUNT_CODE]!,
            // The account wants a rule named for each call it's approving. Locking a prize is two.
            contextRuleIds: Array(countCalls(permission.rootInvocation)).fill(ONLY_RULE),
            expiration: untilLedger,
          }),
        payer,
      );
      return makeCall(send, call);
    },
  };
}
