// Reads and calls the purse contract. Works on the server and in the browser.
import { Asset, contract, hash } from "@stellar/stellar-sdk";
import { CONTRACT_ID, NETWORK_PASSPHRASE } from "./config";
import specEntries from "./purse-spec.json";
import { prepare, PurseError, type Send, type Target } from "./stellar";
import type { State, Team, Tournament } from "./tournament";

/** Every function that changes something, with the arguments the contract takes. */
export interface PurseCalls {
  create: {
    organiser: string;
    details: {
      name: string;
      link: string;
      referee: string;
      amount: bigint;
      first_bps: number;
      result_due: bigint;
      objection_secs: bigint;
    };
  };
  check_in: { id: number; team: { name: string; captain_name: string; captain: string } };
  start: { id: number; list_hash: Uint8Array };
  cancel: { id: number };
  post_result: { id: number; by: string; first: number; second: number; is_ruling: boolean };
  sign: { id: number; captain: string; first: number; second: number };
  object: { id: number; by: string; against: { tag: "Result" | "Refund" } };
  refund: { id: number };
  settle: { id: number };
}

type PurseCall = {
  [Method in keyof PurseCalls]: { method: Method; args: PurseCalls[Method] };
}[keyof PurseCalls];

/** Sends XLM to someone. This goes to the XLM contract, not the purse. */
interface Transfer {
  method: "transfer";
  args: { from: string; to: string; amount: bigint };
}

export type Call = PurseCall | Transfer;

export interface Receipt {
  hash: string;
  /** What the function returned: the new tournament's number for `create`. */
  value: unknown;
}

const NOT_FOUND = 101;
const FIRST_PURSE_ERROR = 101;

const spec = new contract.Spec(specEntries);
const reasons = new Map(spec.errorCases().map((e) => [e.value, e.doc.toString()]));

const purse: Target = {
  open: (options) => new contract.Client(spec, { ...options, contractId: CONTRACT_ID }),
  explain(code = 0) {
    const reason = reasons.get(code);
    if (reason) return new PurseError(reason, code);
    // Numbers below ours come from the XLM contract, and it only refuses `create`.
    if (code > 0 && code < FIRST_PURSE_ERROR) {
      return new PurseError("There isn’t enough XLM in your account for this prize.");
    }
    return new PurseError("The contract refused this. Reload the page and try again.");
  },
};

const xlm: Target = {
  open: (options) =>
    contract.Client.from({ ...options, contractId: Asset.native().contractId(NETWORK_PASSPHRASE) }),
  explain: (code) => new PurseError("The XLM couldn’t be sent. Check the address and try again.", code),
};

function decode(method: string, value: Parameters<typeof spec.funcResToNative>[1]): unknown {
  const result = spec.funcResToNative(method, value);
  return typeof result?.unwrap === "function" ? result.unwrap() : result;
}

/** Makes a call in whichever way the person's account sends things. */
export async function makeCall(send: Send, { method, args }: Call): Promise<Receipt> {
  if (method === "transfer") {
    const { hash } = await send(xlm, method, args);
    return { hash, value: undefined };
  }
  const { hash, returnValue } = await send(purse, method, args);
  return { hash, value: returnValue && decode(method, returnValue) };
}

/** The XLM contract's own error for an ordinary account that nobody has funded yet. */
const ACCOUNT_MISSING = 6;

/** How much XLM an account has, in stroops. */
export async function readBalance(address: string): Promise<bigint> {
  try {
    return (await prepare(xlm, "balance", { id: address })).result as bigint;
  } catch (error) {
    if (error instanceof PurseError && error.code === ACCOUNT_MISSING) return 0n;
    throw error;
  }
}

interface StoredTournament {
  name: string;
  link: string;
  organiser: string;
  referee: string;
  amount: bigint;
  first_bps: number;
  result_due: bigint;
  objection_secs: bigint;
  settles_at: bigint;
  state: { tag: State };
  first?: number | null;
  second?: number | null;
  first_signed: boolean;
  second_signed: boolean;
  first_paid: boolean;
  second_paid: boolean;
  refunds_ended: boolean;
}

/** A tournament and its teams, or undefined if there isn't one with that number. */
export async function readTournament(id: number): Promise<Tournament | undefined> {
  try {
    const [found, list] = await Promise.all([prepare(purse, "get", { id }), prepare(purse, "teams", { id })]);
    const stored = decode("get", found.simulationData.result.retval) as StoredTournament;
    const teamsValue = list.simulationData.result.retval;
    const teams = decode("teams", teamsValue) as { name: string; captain_name: string; captain: string }[];
    return {
      id,
      name: stored.name,
      link: stored.link,
      organiser: stored.organiser,
      referee: stored.referee,
      amount: stored.amount,
      firstBps: stored.first_bps,
      resultDue: Number(stored.result_due),
      objectionSecs: Number(stored.objection_secs),
      settlesAt: Number(stored.settles_at),
      state: stored.state.tag,
      first: stored.first ?? undefined,
      second: stored.second ?? undefined,
      firstSigned: stored.first_signed,
      secondSigned: stored.second_signed,
      firstPaid: stored.first_paid,
      secondPaid: stored.second_paid,
      refundsEnded: stored.refunds_ended,
      teams: teams.map(
        (team): Team => ({ name: team.name, captainName: team.captain_name, captain: team.captain }),
      ),
      // Hashed here, from the same answer as the teams, so it can only match the list on screen.
      listHash: toHex(hash(teamsValue.toXdr())),
    };
  } catch (error) {
    if (error instanceof PurseError && error.code === NOT_FOUND) return undefined;
    throw error;
  }
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (b) => parseInt(b, 16));
