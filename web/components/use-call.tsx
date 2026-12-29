"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { transactionUrl } from "@/lib/config";
import type { Call, Receipt } from "@/lib/purse";
import { useReload } from "./live-tournament";
import { useSigner } from "./signer-provider";

type CallState =
  | { step: "idle" }
  | { step: "preparing" }
  | { step: "needs tap"; label: string; onTap: () => void }
  | { step: "signing" }
  | { step: "sending" }
  | { step: "failed"; reason: string }
  | { step: "done"; summary: string; hash: string };

/**
 * Sends calls as whoever is signed in, and brings the page up to date afterwards. `outcome` shows how
 * it's going and has to be on the page, because some accounts need a second tap there.
 */
export function useCall() {
  const { signer } = useSigner();
  const reload = useReload();
  const attempt = useRef(0);
  const [{ by, ...latest }, setState] = useState<CallState & { by?: string }>({ step: "idle" });
  // After switching accounts, what the last person did is no longer "you".
  const state: CallState = by === signer?.address ? (latest as CallState) : { step: "idle" };
  const asking =
    signer?.kind === "passkey" ? "Waiting for your fingerprint or face…" : `Waiting for ${signer?.name}…`;
  /** What a button says while its call is under way, or undefined when nothing is. */
  const busy = {
    idle: undefined,
    preparing: "Getting it ready…",
    "needs tap": "Waiting for you…",
    signing: asking,
    sending: "Sending…",
    failed: undefined,
    done: undefined,
  }[state.step];

  /**
   * `summary` says what happened, for the message shown once it's on the ledger. Wallets and passkeys
   * always ask before they sign. Test accounts can't, so for anything that can't be undone, `confirm`
   * is the button that asks instead.
   */
  async function send(call: Call, summary: string, confirm?: string): Promise<Receipt | undefined> {
    if (!signer || busy) return undefined;
    const current = ++attempt.current;
    const show = (next: CallState) => {
      if (attempt.current === current) setState({ ...next, by: signer.address });
    };
    const tapOn = (label: string) =>
      new Promise<void>((resolve) => {
        const onTap = () => {
          show({ step: "preparing" });
          resolve();
        };
        show({ step: "needs tap", label, onTap });
      });

    try {
      if (signer.kind === "test") {
        if (confirm) await tapOn(confirm);
        show({ step: "sending" });
      } else {
        show({ step: "preparing" });
      }
      const receipt = await signer.send(call, {
        nextTap: () =>
          tapOn(
            signer.kind === "passkey" ? "Confirm with fingerprint or face" : `Open ${signer.name} to sign`,
          ),
        signing: () => show({ step: "signing" }),
        sending: () => show({ step: "sending" }),
      });
      // Read it again first, so that the page never says "done" beside the old state.
      await reload();
      show({ step: "done", summary, hash: receipt.hash });
      return receipt;
    } catch (error) {
      show({ step: "failed", reason: (error as Error).message });
      return undefined;
    }
  }

  /**
   * Forgets the latest call. People are only offered this while nothing has been signed, because it
   * can't take back a call that was already sent.
   */
  function reset() {
    attempt.current++;
    setState({ step: "idle" });
  }

  const outcome = (
    <div role="status" className="grid justify-items-start gap-3">
      {(state.step === "preparing" || state.step === "sending") && (
        <p>Waiting for the ledger. This takes a few seconds.</p>
      )}
      {state.step === "signing" && (
        <>
          <p>
            {signer?.kind === "wallet"
              ? `Waiting for ${signer.name}. Nothing has been sent yet. If its window didn’t open or you closed it, start again.`
              : "Confirm on your device. Nothing has been sent yet."}
          </p>
          {signer?.kind === "wallet" && (
            <button type="button" className="button" onClick={reset}>
              Start again
            </button>
          )}
        </>
      )}
      {state.step === "needs tap" && (
        <div className="flex flex-wrap gap-3">
          <SecondTap onClick={state.onTap}>{state.label}</SecondTap>
          <button type="button" className="button" onClick={reset}>
            Not now
          </button>
        </div>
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

  return { send, busy, outcome, reset };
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
