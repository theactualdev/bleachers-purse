"use client";

import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  createPasskeyAccount,
  findPasskeyAccount,
  passkeySigner,
  type PasskeyAccount,
} from "@/lib/signers/passkey";
import type { Signer } from "@/lib/signers/signer";
import {
  createTestAccount,
  savedTestAccounts,
  testSigner,
  type TestAccount,
} from "@/lib/signers/test-account";
import { connectWallet, walletSigner, type WalletId } from "@/lib/signers/wallet";

const STORAGE_KEY = "bleachers-purse:connected";

/** Enough to reconnect after a reload without asking the wallet again. */
type Remembered =
  | { kind: "wallet"; id: WalletId; address: string }
  | ({ kind: "passkey" } & PasskeyAccount)
  | { kind: "test"; address: string };

interface SignerContext {
  signer?: Signer;
  testAccounts: TestAccount[];
  chooseWallet(id: WalletId): Promise<void>;
  /** Makes a new passkey, or asks for one made earlier. */
  choosePasskey(which: "new" | "existing"): Promise<void>;
  addTestAccount(name: string): Promise<void>;
  /** The test account with this name, made if there isn't one yet. It doesn't change who is signed in. */
  testAccount(name: string): Promise<TestAccount>;
  pickTestAccount(account: TestAccount): void;
  disconnect(): void;
}

const Context = createContext<SignerContext | undefined>(undefined);

export function useSigner(): SignerContext {
  const value = use(Context);
  if (!value) throw new Error("useSigner needs a SignerProvider above it");
  return value;
}

function restore(accounts: TestAccount[]): Signer | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Remembered | null;
    if (saved?.kind === "wallet") return walletSigner(saved.id, saved.address);
    if (saved?.kind === "passkey") return passkeySigner(saved);
    const account = accounts.find(({ address }) => address === saved?.address);
    return account && testSigner(account);
  } catch {
    return undefined;
  }
}

export function SignerProvider({ children }: { children: ReactNode }) {
  const [signer, setSigner] = useState<Signer>();
  const [testAccounts, setTestAccounts] = useState<TestAccount[]>([]);

  // The browser's storage can only be read after the page has loaded.
  useEffect(() => {
    const accounts = savedTestAccounts();
    setTestAccounts(accounts);
    setSigner(restore(accounts));
  }, []);

  const value = useMemo<SignerContext>(() => {
    const connect = (next: Signer, remember: Remembered) => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(remember));
      setSigner(next);
    };
    const pickTestAccount = (account: TestAccount) =>
      connect(testSigner(account), { kind: "test", address: account.address });
    return {
      signer,
      testAccounts,
      pickTestAccount,
      async chooseWallet(id) {
        const next = await connectWallet(id);
        connect(next, { kind: "wallet", id, address: next.address });
      },
      async choosePasskey(which) {
        const account = await (which === "new" ? createPasskeyAccount() : findPasskeyAccount());
        connect(passkeySigner(account), { kind: "passkey", ...account });
      },
      async testAccount(name) {
        const account = testAccounts.find((saved) => saved.name === name) ?? (await createTestAccount(name));
        setTestAccounts(savedTestAccounts());
        return account;
      },
      async addTestAccount(name) {
        const account = await createTestAccount(name);
        setTestAccounts(savedTestAccounts());
        pickTestAccount(account);
      },
      disconnect() {
        localStorage.removeItem(STORAGE_KEY);
        setSigner(undefined);
      },
    };
  }, [signer, testAccounts]);

  return <Context value={value}>{children}</Context>;
}
