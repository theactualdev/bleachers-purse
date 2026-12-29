// The connection to Stellar testnet: trying calls out, sending them and waiting for the ledger.
import { contract, rpc, type FeeBumpTransaction, type Transaction, type xdr } from "@stellar/stellar-sdk";
import { FRIENDBOT_URL, NETWORK_PASSPHRASE, RPC_URL } from "./config";

/** A refusal or failure with a message that can be shown as it is. */
export class PurseError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
    this.name = "PurseError";
  }
}

type Options = Omit<contract.ClientOptions, "contractId">;
type Prepared = contract.AssembledTransaction<unknown>;

/** A contract the app calls. */
export interface Target {
  open(options: Options): contract.Client | Promise<contract.Client>;
  /** Puts a refusal into words, from its error number if it had one. */
  explain(code: number | undefined): PurseError;
}

/** An ordinary account, which can send transactions and pay their fees. */
export interface Sender {
  address: string;
  signTransaction: contract.SignTransaction;
}

export interface Sent {
  hash: string;
  returnValue?: xdr.ScVal;
}

/** Makes one call and waits until it's on the ledger. */
export type Send = (target: Target, method: string, args: object) => Promise<Sent>;

const SENDING_LIMIT_MS = 90_000;

export const server = new rpc.Server(RPC_URL, { timeout: 20_000 });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Phone connections drop requests, so reads and repeated sends get a few tries. */
export async function retry<T>(action: () => Promise<T>, attempts = 4): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (attempt === attempts) throw error;
      await sleep(attempt * 800);
    }
  }
}

function throwIfRefused({ simulation }: Prepared, target: Target) {
  if (!simulation || !rpc.Api.isSimulationError(simulation)) return;
  // This is the person's own account saying no, so it mustn't be blamed on the contract.
  if (/Error\(Auth, /.test(simulation.error)) {
    throw new PurseError("Your account couldn’t approve this, so nothing was sent. Sign in again, or use another account.");
  }
  const code = /Error\(Contract, #(\d+)\)/.exec(simulation.error)?.[1];
  throw target.explain(code === undefined ? undefined : Number(code));
}

/** Tries a call out on the network without sending it. */
export async function prepare(
  target: Target,
  method: string,
  args: object,
  from?: Sender,
): Promise<Prepared> {
  let call: Prepared;
  try {
    call = await retry(async () => {
      const client = await target.open({
        rpcUrl: RPC_URL,
        networkPassphrase: NETWORK_PASSPHRASE,
        server,
        publicKey: from?.address,
        signTransaction: from?.signTransaction,
      });
      return (client as unknown as Record<string, (args: object) => Promise<Prepared>>)[method]!(args);
    });
  } catch (error) {
    // The library says "Account not found" for a new account and for no connection alike.
    if (from && /^Account not found/.test((error as Error).message)) {
      throw new PurseError(
        "Testnet couldn’t find your account. If it’s new, get free test XLM first. If not, check your connection.",
      );
    }
    throw new PurseError("Stellar testnet isn’t answering. Check your connection and try again.");
  }
  throwIfRefused(call, target);
  return call;
}

/** Sends a signed transaction and waits until it's on the ledger. Sending the same one twice is harmless. */
export async function submit(signed: Transaction | FeeBumpTransaction): Promise<Sent> {
  const deadline = Date.now() + SENDING_LIMIT_MS;
  const sent = await retry(async () => {
    const answer = await server.sendTransaction(signed);
    if (answer.status === "TRY_AGAIN_LATER") throw new PurseError("Testnet is busy. Try again.");
    return answer;
  });
  if (sent.status === "ERROR") {
    throw new PurseError("Testnet didn’t accept the transaction. Try again.");
  }
  while (Date.now() < deadline) {
    const answer = await retry(() => server.getTransaction(sent.hash));
    if (answer.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return { hash: sent.hash, returnValue: answer.returnValue };
    }
    if (answer.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new PurseError("Something changed while this was being sent. Check the page and try again.");
    }
    await sleep(1_000);
  }
  throw new PurseError("Testnet hasn’t confirmed this yet. Reload in a minute before trying again.");
}

/** Calls from an ordinary account, which signs the whole transaction. */
export function sendFrom(sender: Sender): Send {
  return async (target, method, args) => {
    const call = await prepare(target, method, args, sender);
    await call.sign();
    return submit(call.signed!);
  };
}

/** Signs the permission an account gives for one exact call, until the ledger with that number. */
export type Authorize = (
  permission: xdr.SorobanAuthorizationEntry,
  untilLedger: number,
) => Promise<xdr.SorobanAuthorizationEntry>;

/**
 * Calls from an account that is itself a contract, such as a passkey's. Those can't send
 * transactions, so `payer` sends it and pays the fee. It can't change what the account signed.
 */
export function sendFor(address: string, authorize: Authorize, payer: Sender): Send {
  return async (target, method, args) => {
    const call = await prepare(target, method, args, payer);
    if (call.needsNonInvokerSigningBy().includes(address)) {
      await call.signAuthEntries({
        address,
        authorizeEntry: async (permission, _signer, untilLedger) => authorize(permission, untilLedger),
      });
      // Checking the signature reads more of the ledger than the first try did, so try it again.
      await retry(() => call.simulate());
      throwIfRefused(call, target);
    }
    await call.sign();
    return submit(call.signed!);
  };
}

/** Puts free test XLM in an ordinary account, creating it if needed. */
export async function getTestXlm(address: string): Promise<void> {
  await retry(async () => {
    const response = await fetch(`${FRIENDBOT_URL}?addr=${address}`);
    // A 400 can mean an earlier try worked but its answer was lost, so the account decides.
    if (!response.ok && response.status !== 400) throw new Error(`HTTP ${response.status}`);
    await server.getAccount(address);
  }).catch(() => {
    throw new PurseError("Couldn’t get free test XLM right now. Try again in a minute.");
  });
}
