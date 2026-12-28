// Throwaway testnet accounts kept in this browser, so anyone can try every role without a wallet.
// The keys are not protected, which is only acceptable because test XLM has no value.
import { contract, Keypair } from "@stellar/stellar-sdk";
import { NETWORK_PASSPHRASE } from "../config";
import { makeCall } from "../purse";
import { getTestXlm, sendFrom } from "../stellar";
import type { Signer } from "./signer";

const STORAGE_KEY = "bleachers-purse:test-accounts";

export interface TestAccount {
  name: string;
  address: string;
  secret: string;
}

export function savedTestAccounts(): TestAccount[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as TestAccount[];
  } catch {
    return [];
  }
}

/** Suggested in the order a tournament needs them. */
export function nextTestName(taken: TestAccount[]): string {
  const captains = taken.filter((account) => account.name.startsWith("Captain")).length;
  const roles = ["Organiser", "Referee"].filter((role) => !taken.some((a) => a.name === role));
  return roles[0] ?? `Captain ${captains + 1}`;
}

export async function createTestAccount(name: string): Promise<TestAccount> {
  const keys = Keypair.random();
  const account = { name, address: keys.publicKey(), secret: keys.secret() };
  await getTestXlm(account.address);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...savedTestAccounts(), account]));
  return account;
}

export function testSigner({ name, address, secret }: TestAccount): Signer {
  const { signTransaction } = contract.basicNodeSigner(Keypair.fromSecret(secret), NETWORK_PASSPHRASE);
  return {
    kind: "test",
    name: `${name} (test)`,
    address,
    send: (call) => makeCall(sendFrom({ address, signTransaction }), call),
  };
}
