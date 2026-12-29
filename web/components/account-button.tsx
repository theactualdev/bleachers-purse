"use client";

import { usePathname } from "next/navigation";
import { useId, useRef, useState } from "react";
import { shortAddress } from "@/lib/format";
import { getTestXlm } from "@/lib/stellar";
import { nextTestName } from "@/lib/signers/test-account";
import { loadPasskeys } from "@/lib/signers/passkey";
import { loadKit, WALLETS, type Wallet } from "@/lib/signers/wallet";
import { describeBalance, useBalance } from "./balance";
import { PasskeyWithdrawal } from "./passkey-withdrawal";
import { useSigner } from "./signer-provider";

/** Shows who is signed in, and opens the choice of passkeys, wallets and test accounts. */
export function AccountButton({ label = "Sign in" }: { label?: string }) {
  const { signer, testAccounts, chooseWallet, choosePasskey, addTestAccount, pickTestAccount, disconnect } =
    useSigner();
  // Captains arrive on these pages from a link. Everywhere else, a newcomer is more likely to be looking.
  const isForCaptains = /\/(register|result)$/.test(usePathname());
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  /** Goes up whenever something here changes what the account holds. */
  const [changes, setChanges] = useState(0);
  const balance = useBalance(isOpen ? signer?.address : undefined, changes);

  async function attempt(what: string, action: () => Promise<void> | void, success = "") {
    setBusy(what);
    setMessage("");
    try {
      await action();
      if (success) setMessage(success);
      else dialog.current?.close();
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy("");
    }
  }

  function open() {
    dialog.current?.showModal();
    setIsOpen(true);
    // If either fails, signing in tries again and shows why.
    loadKit().catch(() => {});
    loadPasskeys().catch(() => {});
  }

  /** Nothing is disabled meanwhile: a window that was blocked or closed never answers. */
  async function connect({ id, name, opensWindow }: Wallet) {
    setMessage(
      opensWindow
        ? `Waiting for ${name}. If its window didn’t open, allow pop-ups for this site and try again.`
        : `Waiting for ${name}…`,
    );
    try {
      await chooseWallet(id);
      dialog.current?.close();
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  const newName = nextTestName(testAccounts);

  const passkeyChoices = (
    <div className="grid gap-3">
      <h3 className="font-bold">With your fingerprint or face, for captains</h3>
      <p className="text-muted text-[0.9375rem]">
        Nothing to install. Your phone makes an account that only you can sign for, using the same
        check that unlocks it. If your team wins, the prize goes there, and you can send it on.
      </p>
      <p className="text-muted text-[0.9375rem]">
        Keep the passkey your phone saves. Without it, nobody can open the account, including us.
      </p>
      <button
        type="button"
        className="button"
        disabled={busy !== ""}
        onClick={() => attempt("new passkey", () => choosePasskey("new"))}
      >
        {busy === "new passkey" ? "Setting up your account…" : "Set up with fingerprint or face"}
      </button>
      <button
        type="button"
        className="button"
        disabled={busy !== ""}
        onClick={() => attempt("old passkey", () => choosePasskey("existing"))}
      >
        {busy === "old passkey" ? "Opening your account…" : "I’ve done this before"}
      </button>
    </div>
  );

  const walletChoices = (
    <div className="grid gap-3">
      <h3 className="font-bold">{signer ? "Switch to a wallet" : "With a Stellar wallet"}</h3>
      {WALLETS.map((wallet) => (
        <button
          key={wallet.id}
          type="button"
          className="button justify-between gap-4 text-left"
          disabled={busy !== ""}
          onClick={() => connect(wallet)}
        >
          {wallet.name}
          <span className="text-[0.9375rem] font-normal">{wallet.note}</span>
        </button>
      ))}
    </div>
  );

  const testChoices = (
    <div className="grid gap-3">
      <h3 className="font-bold">Try it with test money</h3>
      <p className="text-muted text-[0.9375rem]">
        A test account has free test XLM and is kept in this browser. Make one for each person and
        switch between them to play every part yourself.
      </p>
      {testAccounts.map((account) => (
        <button
          key={account.address}
          type="button"
          className="button justify-between gap-4"
          aria-pressed={account.address === signer?.address}
          disabled={busy !== ""}
          onClick={() => attempt(account.address, () => pickTestAccount(account))}
        >
          {account.name}
          <span className="text-[0.9375rem] font-normal">
            {account.address === signer?.address ? "Signed in" : shortAddress(account.address)}
          </span>
        </button>
      ))}
      <button
        type="button"
        className="button button-main"
        disabled={busy !== ""}
        onClick={() => attempt("new", () => addTestAccount(newName))}
      >
        {busy === "new" ? "Making the account…" : `Make a test account: ${newName}`}
      </button>
    </div>
  );

  return (
    <>
      <button type="button" className="button" onClick={open}>
        {signer ? (
          <span className="whitespace-nowrap">
            {signer.name}{" "}
            <span className="hidden font-normal sm:inline">{shortAddress(signer.address)}</span>
          </span>
        ) : (
          label
        )}
      </button>

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => {
          setIsOpen(false);
          setMessage("");
        }}
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        className="m-auto w-[min(34rem,calc(100vw-2rem))] bg-surface text-text backdrop:bg-text/60"
      >
        <div className="grid gap-8 p-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id={titleId}>{signer ? "Your account" : "Sign in"}</h2>
            <button type="button" className="button" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </div>

          {signer && (
            <div className="grid gap-3">
              <p>
                Signed in with {signer.kind === "test" && "a test account, "}
                {signer.name}. This is your address, which you can send to an organiser or referee:
              </p>
              <code className="bg-bg p-3 text-[0.9375rem] break-all">{signer.address}</code>
              <p>
                Balance: <strong>{describeBalance(balance)}</strong>
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    attempt("copy", () => navigator.clipboard.writeText(signer.address), "Address copied.")
                  }
                >
                  Copy address
                </button>
                {signer.kind !== "passkey" && (
                  <button
                    type="button"
                    className="button"
                    disabled={busy !== ""}
                    onClick={() =>
                      attempt(
                        "fund",
                        async () => {
                          await getTestXlm(signer.address);
                          setChanges(changes + 1);
                        },
                        "Your account has free test XLM.",
                      )
                    }
                  >
                    {busy === "fund" ? "Getting test XLM…" : "Get free test XLM"}
                  </button>
                )}
                <button type="button" className="button" onClick={disconnect}>
                  Sign out
                </button>
              </div>
              {isOpen && signer.kind === "passkey" && (
                <PasskeyWithdrawal
                  address={signer.address}
                  balance={balance}
                  onSent={() => setChanges(changes + 1)}
                />
              )}
            </div>
          )}

          {/* Whoever is using test accounts is most likely here to switch between them. */}
          {signer?.kind === "test" || (!signer && !isForCaptains) ? (
            <>
              {testChoices}
              {passkeyChoices}
              {walletChoices}
            </>
          ) : (
            <>
              {/* A second passkey account would only be somewhere to lose a prize. */}
              {signer?.kind !== "passkey" && passkeyChoices}
              {walletChoices}
              {testChoices}
            </>
          )}

          <p role="status" className="bg-surface sticky bottom-0 py-4 font-bold empty:py-0">
            {message}
          </p>
        </div>
      </dialog>
    </>
  );
}
