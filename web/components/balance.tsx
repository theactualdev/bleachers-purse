"use client";

import { useEffect, useState } from "react";
import { readBalance } from "@/lib/purse";
import { formatXlm } from "@/lib/tournament";

/** In stroops, or undefined while it's being read. */
export type AccountBalance = bigint | "unknown" | undefined;

/** What an account holds. It's read again whenever `version` changes, and not at all without an address. */
export function useBalance(address: string | undefined, version = 0): AccountBalance {
  const [read, setRead] = useState<{ address: string; balance: bigint | "unknown" }>();
  useEffect(() => {
    if (!address) return;
    let current = true;
    readBalance(address).then(
      (balance) => current && setRead({ address, balance }),
      () => current && setRead({ address, balance: "unknown" }),
    );
    return () => {
      current = false;
    };
  }, [address, version]);
  // After switching accounts, the last one's balance mustn't be shown as this one's.
  return read && read.address === address ? read.balance : undefined;
}

export function describeBalance(balance: AccountBalance): string {
  if (balance === undefined) return "Checking…";
  if (balance === "unknown") return "Couldn’t be read. Check your connection.";
  return `${formatXlm(balance)} test XLM`;
}

export function Balance({ address }: { address: string }) {
  return <>{describeBalance(useBalance(address))}</>;
}
