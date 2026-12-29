"use client";

import { contractUrl, EXAMPLES, transactionUrl } from "@/lib/config";
import { useTournament } from "./live-tournament";
import { Moves } from "./moves";
import { Journey, Pitch } from "./pitch";
import { Result, Status } from "./status";
import type { TournamentPage } from "./tournament-nav";

/**
 * Where the prize stands, and what the person looking can do about it. People open the prize page to
 * look and the result page to act, so on phones that decides which comes first.
 */
export function Standing({ page }: { page: TournamentPage }) {
  const moves = <Moves page={page} />;
  return (
    <div className="standing">
      <div className="grid gap-3">
        {page === "result" && <Result />}
        <Status />
      </div>
      {page === "result" && moves}
      <Stage />
      {page !== "result" && moves}
    </div>
  );
}

/** The pitch, how far the prize has got, and where to check both without trusting this site. */
export function Stage() {
  const { id } = useTournament().tournament;
  return (
    <div className="stage">
      <Pitch />
      <Journey />
      {id === EXAMPLES.paid && EXAMPLES.payment ? (
        <a className="tap" href={transactionUrl(EXAMPLES.payment)} target="_blank" rel="noreferrer">
          See this payment on the public ledger
        </a>
      ) : (
        <div>
          <a className="tap" href={contractUrl} target="_blank" rel="noreferrer">
            Check the contract on the public ledger
          </a>
          <p className="text-muted text-[0.9375rem]">
            It can hold several prizes at once, so its balance may not match this one.
          </p>
        </div>
      )}
    </div>
  );
}
