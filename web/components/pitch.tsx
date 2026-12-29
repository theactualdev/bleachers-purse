"use client";

import type { CSSProperties } from "react";
import { formatXlm, journey, moneyNow, shares, whereMoneyIs, type State } from "@/lib/tournament";
import { useTournament } from "./live-tournament";

const DISC_NOTE: Record<State, string> = {
  Open: "not started",
  Started: "locked",
  Posted: "locked",
  Frozen: "on hold",
  RefundPending: "locked",
  PaymentDue: "still locked",
  Paid: "paid out",
  Refunded: "returned",
  Cancelled: "returned",
};

const TONE: Partial<Record<State, string>> = {
  Frozen: "hold",
  Paid: "paid",
  Refunded: "returned",
  Cancelled: "returned",
};

/** Numbers can be long, so each one is sized by how many characters it has to fit in. */
const fit = (text: string) => ({ "--characters": text.length }) as CSSProperties;

/**
 * A pitch seen from above. Whatever is filled in is where the money is: the centre circle while the
 * contract holds it, and the winners' boxes once they're paid.
 */
export function Pitch() {
  const { tournament } = useTournament();
  const { amount, firstBps, state, teams } = tournament;
  const { held, returned } = whereMoneyIs(tournament);
  const share = shares(amount, firstBps);
  const inTheMiddle = formatXlm(held > 0n ? held : amount);

  const places = [
    {
      name: "First",
      share: share.first,
      team: tournament.first,
      signed: tournament.firstSigned,
      paid: share.first > 0n && (tournament.firstPaid || state === "Paid"),
    },
    {
      name: "Second",
      share: share.second,
      team: tournament.second,
      signed: tournament.secondSigned,
      paid: share.second > 0n && (tournament.secondPaid || state === "Paid"),
    },
  ];

  return (
    <figure className="pitch-frame">
      <div className="pitch" data-tone={TONE[state]}>
        <svg viewBox="0 0 360 236" aria-hidden="true">
          {/* Until it starts, the organiser can still take the prize out, so the line has a way out. */}
          <path d={state === "Open" ? "M214 226H350V10H10V226H146" : "M10 10H350V226H10Z"} />
          <path
            d={
              state === "Frozen"
                ? "M180 10V26M180 37V48M180 188V199M180 210V226"
                : "M180 10V56M180 180V226"
            }
          />
          {places.map(({ name, signed, paid }, index) => (
            <g key={name} transform={index === 0 ? undefined : "translate(248)"}>
              <rect className="pitch-fill" data-full={paid} x="10" y="54" width="92" height="128" />
              <rect
                className="pitch-box"
                data-signed={signed && state === "Posted"}
                x="10"
                y="54"
                width="92"
                height="128"
              />
            </g>
          ))}
          <circle className="pitch-fill" data-full={held > 0n} cx="180" cy="118" r="62" />
          <circle cx="180" cy="118" r="62" />
        </svg>

        <div className="pitch-disc" data-full={held > 0n}>
          <p className="pitch-number" style={fit(inTheMiddle)}>
            {inTheMiddle}
          </p>
          <p>test XLM</p>
          <p>{DISC_NOTE[state]}</p>
        </div>

        {places.map(({ name, share, team, signed, paid }) => (
          <div key={name} className="pitch-half">
            {state === "Posted" && <p className="pitch-note">{signed ? "Signed" : "Not signed yet"}</p>}
            {returned === 0n && (
              <div className="pitch-prize" data-full={paid}>
                <p>{name}</p>
                <p className="pitch-number" style={fit(formatXlm(share))}>
                  {formatXlm(share)}
                </p>
              </div>
            )}
            {team !== undefined && <p className="pitch-team">{teams[team]?.name}</p>}
          </div>
        ))}
      </div>
      <figcaption>
        {moneyNow(tournament)} <span className="text-muted">Test XLM has no real value.</span>
      </figcaption>
    </figure>
  );
}

/** How far the prize has got, with the ball at the latest step. */
export function Journey() {
  const { steps, at, stopped } = journey(useTournament().tournament);
  return (
    <ol className="journey" aria-label="How far the prize has got">
      {steps.map((step, index) => (
        <li
          key={step}
          data-reached={index <= at}
          data-blocked={stopped && index === at + 1}
          aria-current={index === at ? "step" : undefined}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {index === at ? (
              <>
                <circle cx="12" cy="12" r="10" />
                <path d="m12 7 4.8 3.5-1.8 5.6H9l-1.8-5.6z" />
              </>
            ) : (
              <circle cx="12" cy="12" r="5" />
            )}
          </svg>
          {step}
          {stopped && index === at + 1 && <span className="sr-only"> (stopped before this)</span>}
        </li>
      ))}
    </ol>
  );
}
