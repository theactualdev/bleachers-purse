"use client";

import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { BLEACHERS_HOST } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import { checkDraft, type Draft } from "@/lib/new-tournament";
import { formatXlm, LIMITS, parseXlm, shares } from "@/lib/tournament";
import { AccountButton } from "./account-button";
import { Balance } from "./balance";
import { useSigner } from "./signer-provider";
import { TextField } from "./text-field";
import { useCall } from "./use-call";

const HOUR = 3_600;
const SHORT_WAIT = 12 * HOUR;
const WAITS = [
  [60, "1 minute, for trying it out"],
  [HOUR, "1 hour"],
  [6 * HOUR, "6 hours"],
  [SHORT_WAIT, "12 hours"],
  [24 * HOUR, "24 hours"],
  [48 * HOUR, "48 hours"],
  [7 * 24 * HOUR, "7 days"],
] as const;

const FIRST_SHARES = [100, 90, 80, 70, 60, 50];

const EMPTY: Draft = {
  name: "",
  link: "",
  prize: "",
  firstShare: "70",
  referee: "",
  resultDue: "",
  objectionSecs: String(24 * HOUR),
};

export function NewTournament() {
  const { signer, testAccount, pickTestAccount } = useSigner();
  const { send, busy, outcome } = useCall();
  const router = useRouter();
  const [draft, setDraft] = useState(EMPTY);
  const [checked, setChecked] = useState<ReadonlySet<keyof Draft>>(new Set());

  const { errors, details } = checkDraft(draft, signer?.address, Math.floor(Date.now() / 1000));
  const shown = (name: keyof Draft) => (checked.has(name) ? errors[name] : undefined);
  const set = (name: keyof Draft, value: string) => setDraft((old) => ({ ...old, [name]: value }));

  const field = (name: keyof Draft) => ({
    name,
    value: draft[name],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set(name, event.target.value),
    onBlur: () => draft[name] && setChecked(new Set([...checked, name])),
  });

  async function lock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setChecked(new Set(Object.keys(EMPTY) as (keyof Draft)[]));
    if (!details) {
      const firstWrong = Object.keys(EMPTY).find((name) => name in errors);
      form.querySelector<HTMLElement>(`[name="${firstWrong}"]`)?.focus();
      return;
    }
    if (!signer) return;
    const locked = await send(
      { method: "create", args: { organiser: signer.address, details } },
      "The prize is locked.",
    );
    if (locked) router.push(`/t/${locked.value}`);
  }

  const amount = parseXlm(draft.prize);
  // Someone who came to try it out may already be signed in with an account that isn't for testing.
  const isTesting = signer?.kind === "test" && signer.name !== "Referee";
  const split = amount ? shares(amount, Number(draft.firstShare) * 100) : undefined;

  return (
    <form onSubmit={lock} noValidate className="grid gap-10">
      {!isTesting && (
        <div className="bg-surface grid max-w-[34rem] justify-items-start gap-3 p-4">
          <p>
            {signer && `You’re signed in with ${signer.name}, so the prize would come from that account. `}
            Just trying it out? Use a test organiser. It comes with free test XLM, so there’s nothing to
            install or pay.
          </p>
          <TestAccountButton
            label="Use a test organiser"
            main
            action={async () => pickTestAccount(await testAccount("Organiser"))}
          />
        </div>
      )}
      <fieldset className="grid gap-5">
        <legend className="font-display mb-4 text-3xl font-extrabold">The tournament</legend>
        <TextField
          {...field("name")}
          label="Name"
          error={shown("name")}
          autoComplete="off"
          help="Everyone can see it, and it can’t be changed later."
        />
        <TextField
          {...field("link")}
          label="Its page on Bleachers, if it has one"
          error={shown("link")}
          type="url"
          inputMode="url"
          placeholder={`https://${BLEACHERS_HOST}/…`}
        />
        <TextField
          {...field("resultDue")}
          label="Result due by"
          error={shown("resultDue")}
          type="datetime-local"
          help={`Up to ${LIMITS.maxDueDays} days away. If there’s no result by then, you can ask for a refund, and any captain can stop it.`}
        />
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="font-display mb-4 text-3xl font-extrabold">The prize</legend>
        <TextField
          {...field("prize")}
          label="Prize in XLM"
          error={shown("prize")}
          inputMode="decimal"
          autoComplete="off"
        />
        <div className="field">
          <label htmlFor="firstShare">First place gets</label>
          <select id="firstShare" {...field("firstShare")}>
            {FIRST_SHARES.map((share) => (
              <option key={share} value={share}>
                {share}%
              </option>
            ))}
          </select>
          <p className="field-help" aria-live="polite">
            {split && split.second > 0n
              ? `${formatXlm(split.first)} XLM to first place and ${formatXlm(split.second)} XLM to second.`
              : split
                ? `All ${formatXlm(split.first)} XLM to first place.`
                : "Second place gets the rest."}
          </p>
        </div>
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="font-display mb-4 text-3xl font-extrabold">The referee</legend>
        <TextField
          {...field("referee")}
          label="Referee’s Stellar address"
          error={shown("referee")}
          autoComplete="off"
          spellCheck={false}
          help="The referee checks captains in and posts the result. Pick someone the captains trust, because you can’t change this later."
        />
        <TestAccountButton
          label="Use a test referee"
          action={async () => set("referee", (await testAccount("Referee")).address)}
        />
        <div className="field">
          <label htmlFor="objectionSecs">Time to object to a result</label>
          <select id="objectionSecs" {...field("objectionSecs")}>
            {WAITS.map(([seconds, label]) => (
              <option key={seconds} value={seconds}>
                {label}
              </option>
            ))}
          </select>
          <p className="field-help" aria-live="polite">
            {Number(draft.objectionSecs) < SHORT_WAIT
              ? "That’s short. A captain who doesn’t check their phone could miss it."
              : "It pays sooner if both finalists sign the result."}
          </p>
        </div>
      </fieldset>

      <div className="grid justify-items-start gap-4">
        {signer && (
          <p>
            The prize comes from {signer.name}, {shortAddress(signer.address)}. Balance:{" "}
            <strong>
              <Balance address={signer.address} />
            </strong>
          </p>
        )}
        {signer ? (
          <button type="submit" className="button button-main" disabled={!!busy}>
            {busy ?? `Lock ${amount ? `${formatXlm(amount)} XLM` : "the prize"}`}
          </button>
        ) : (
          <>
            <p>Sign in with the account the prize will come from.</p>
            <AccountButton />
          </>
        )}
        {outcome}
      </div>
    </form>
  );
}

/** Making a test account takes a few seconds, and can fail when testnet is busy. */
function TestAccountButton({
  label,
  main = false,
  action,
}: {
  label: string;
  main?: boolean;
  action(): Promise<void>;
}) {
  const [isMaking, setIsMaking] = useState(false);
  const [problem, setProblem] = useState("");
  async function make() {
    setIsMaking(true);
    setProblem("");
    try {
      await action();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setIsMaking(false);
    }
  }
  return (
    <div className="grid justify-items-start gap-3">
      <button
        type="button"
        className={main ? "button button-main" : "button"}
        disabled={isMaking}
        onClick={make}
      >
        {isMaking ? "Making the account…" : label}
      </button>
      {problem && (
        <p role="alert" className="field-error">
          {problem}
        </p>
      )}
    </div>
  );
}
