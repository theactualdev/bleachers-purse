"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { transactionUrl } from "@/lib/config";
import type { Call, Receipt } from "@/lib/purse";
import { useReload } from "./live-tournament";
import { useSigner } from "./signer-provider";

type CallState =
  | { step: "idle" }
  | { step: "sending" }
  | { step: "needs tap"; onTap: () => void }
  | { step: "failed"; reason: string }
  | { step: "done"; summary: string; hash: string };

/**
 * Sends calls as whoever is connected, and brings the page up to date afterwards. `outcome` shows how
 * it's going and has to be on the page, because some accounts need a second tap there.
 */
export function useCall() {
  const { signer } = useSigner();
  const reload = useReload();
  const attempt = useRef(0);
  const [{ by, ...latest }, setState] = useState<CallState & { by?: string }>({ step: "idle" });
  // After switching accounts, what the last person did is no longer "you".
  const state: CallState = by === signer?.address ? (latest as CallState) : { step: "idle" };
  const busy = state.step === "sending" || state.step === "needs tap";

  /** `summary` says what happened, for the message shown once it's on the ledger. */
  async function send(call: Call, summary: string): Promise<Receipt | undefined> {
    if (!signer || busy) return undefined;
    const current = ++attempt.current;
    const show = (next: CallState) => {
      if (attempt.current === current) setState({ ...next, by: signer.address });
    };
    const nextTap = () =>
      new Promise<void>((resolve) => {
        const onTap = () => {
          show({ step: "sending" });
          resolve();
        };
        show({ step: "needs tap", onTap });
      });

    show({ step: "sending" });
    try {
      const receipt = await signer.send(call, nextTap);
      // Read it again first, so that the page never says "done" beside the old state.
      await reload();
      show({ step: "done", summary, hash: receipt.hash });
      return receipt;
    } catch (error) {
      show({ step: "failed", reason: (error as Error).message });
      return undefined;
    }
  }

  function startAgain() {
    attempt.current++;
    setState({ step: "idle" });
  }

  const outcome = (
    <div role="status" className="grid justify-items-start gap-3">
      {state.step === "sending" && (
        <>
          <p>
            {signer?.kind === "wallet"
              ? `Waiting for ${signer.name}, then for the ledger. If its window didn’t open or you closed it, start again.`
              : "Waiting for the ledger. This takes a few seconds."}
          </p>
          {signer?.kind === "wallet" && (
            <button type="button" className="button" onClick={startAgain}>
              Start again
            </button>
          )}
        </>
      )}
      {state.step === "needs tap" && (
        <SecondTap onClick={state.onTap}>
          {signer?.kind === "passkey"
            ? "Confirm with fingerprint or face"
            : `Open ${signer?.name} to sign`}
        </SecondTap>
      )}
      {state.step === "failed" && <p className="field-error">{state.reason}</p>}
      {state.step === "done" && (
        <p>
          <strong>{state.summary}</strong>{" "}
          <a href={transactionUrl(state.hash)} target="_blank" rel="noreferrer">
            See it on the public ledger
          </a>
        </p>
      )}
    </div>
  );

  return { send, busy, outcome };
}

/** Nothing goes on until this is tapped, and on a phone it can start out below the screen's edge. */
function SecondTap(props: ComponentProps<"button">) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.scrollIntoView({ block: "center" });
    button.current?.focus({ preventScroll: true });
  }, []);
  return <button ref={button} type="button" className="button button-main" {...props} />;
}
