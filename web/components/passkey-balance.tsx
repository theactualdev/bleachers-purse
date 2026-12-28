"use client";

import { useEffect, useState, type FormEvent } from "react";
import { readBalance } from "@/lib/purse";
import { isAccountAddress } from "@/lib/registration";
import { formatXlm } from "@/lib/tournament";
import { TextField } from "./text-field";
import { useCall } from "./use-call";

/** What a passkey account holds, and a way to move it on. No wallet app can open these accounts. */
export function PasskeyBalance({ address }: { address: string }) {
  const { send, busy, outcome } = useCall();
  const [balance, setBalance] = useState<bigint>();
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(0);

  useEffect(() => {
    let current = true;
    readBalance(address).then(
      (amount) => current && setBalance(amount),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [address, sent]);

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
    if (receipt) setSent(sent + 1);
  }

  return (
    <div className="grid gap-4">
      <p>
        {balance === undefined
          ? "Checking what it holds…"
          : balance === 0n
            ? "It holds no XLM. If your team wins, the prize arrives here."
            : `It holds ${formatXlm(balance)} XLM.`}
      </p>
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
          <button type="submit" className="button justify-self-start" disabled={busy}>
            {busy ? "Sending…" : `Send all ${formatXlm(balance)} XLM`}
          </button>
        </form>
      )}
      {outcome}
    </div>
  );
}
