"use client";

import { useState, type FormEvent } from "react";
import { isAccountAddress } from "@/lib/registration";
import { formatXlm } from "@/lib/tournament";
import type { AccountBalance } from "./balance";
import { TextField } from "./text-field";
import { useCall } from "./use-call";

/** A way to move on what a passkey account holds. No wallet app can open these accounts. */
export function PasskeyWithdrawal({
  address,
  balance: read,
  onSent,
}: {
  address: string;
  balance: AccountBalance;
  onSent(): void;
}) {
  const { send, busy, outcome } = useCall();
  const [error, setError] = useState<string>();
  const balance = typeof read === "bigint" ? read : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const to = String(new FormData(event.currentTarget).get("to")).trim();
    // Another contract might not be able to send it on, so only ordinary accounts are allowed.
    const valid = isAccountAddress(to) && to.startsWith("G");
    setError(valid ? undefined : "That isn’t a Stellar address. Copy it again. It starts with G and has 56 characters.");
    if (!valid || !balance) return;
    const receipt = await send(
      { method: "transfer", args: { from: address, to, amount: balance } },
      `${formatXlm(balance)} XLM sent.`,
    );
    if (receipt) onSent();
  }

  return (
    <div className="grid gap-4">
      {balance === 0n && <p>If your team wins, the prize arrives here.</p>}
      {!!balance && (
        <form onSubmit={submit} noValidate className="grid gap-4">
          <TextField
            name="to"
            label="Send it to a wallet"
            error={error}
            help="Paste the wallet’s own address. Exchange addresses need a memo, which this can’t add, so the money would be lost."
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="button justify-self-start" disabled={!!busy}>
            {busy ?? `Send all ${formatXlm(balance)} XLM`}
          </button>
        </form>
      )}
      {outcome}
    </div>
  );
}
