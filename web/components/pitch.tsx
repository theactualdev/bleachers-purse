"use client";

import { formatXlm, shares, type State } from "@/lib/tournament";
import { useTournament } from "./live-tournament";

const CIRCLE_NOTE: Record<State, string> = {
  Open: "locked, not started",
  Started: "locked",
  Posted: "locked",
  Frozen: "on hold",
  RefundPending: "locked",
  PaymentDue: "part paid",
  Paid: "paid out",
  Refunded: "returned",
  Cancelled: "returned",
};

/** Where the money is: the whole prize on the centre spot, and each finalist's share in their half. */
export function Pitch() {
  const { tournament } = useTournament();
  const { amount, firstBps, state, teams } = tournament;
  const { first, second } = shares(amount, firstBps);
  const returned = state === "Refunded" || state === "Cancelled";

  const half = (place: "First" | "Second", share: bigint, index?: number, signed?: boolean, paid?: boolean) => {
    const team = index === undefined ? undefined : teams[index];
    const note = paid && share > 0n ? "Paid" : signed ? "Signed" : state === "Posted" ? "Not signed yet" : "";
    return (
      <div className="pitch-half">
        <div className="pitch-box">
          <p className="text-chalk-muted">{place} place</p>
          <p className="font-display text-3xl font-extrabold tabular-nums">
            {share > 0n ? `${formatXlm(share)} XLM` : "No prize"}
          </p>
          {team && <p className="line-clamp-2 leading-tight font-bold">{team.name}</p>}
          {team && note && <p className="text-chalk-muted">{note}</p>}
        </div>
      </div>
    );
  };

  return (
    <section aria-label="The prize" className="pitch">
      {half("First", returned ? 0n : first, tournament.first, tournament.firstSigned, tournament.firstPaid)}
      {half("Second", returned ? 0n : second, tournament.second, tournament.secondSigned, tournament.secondPaid)}
      <div className="pitch-circle">
        <p className="font-display text-6xl leading-none font-black tabular-nums md:text-7xl">
          {formatXlm(amount)}
        </p>
        <p className="font-display text-2xl leading-tight font-extrabold">XLM</p>
        <p className="mt-1 text-[0.9375rem] leading-tight">{CIRCLE_NOTE[state]}</p>
      </div>
    </section>
  );
}
