"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { isExample } from "@/lib/config";
import { describeDuration } from "@/lib/format";
import { fromHex } from "@/lib/purse";
import {
  captainIndex,
  formatXlm,
  movesFor,
  roleOf,
  type Move,
  type Tournament,
} from "@/lib/tournament";
import { AccountButton } from "./account-button";
import { useNow } from "./clock";
import { useTournament } from "./live-tournament";
import { CopyLink } from "./registration";
import { ResultForm } from "./result-form";
import { useSigner } from "./signer-provider";
import { Summary } from "./summary";
import { TOURNAMENT_PAGES, type TournamentPage } from "./tournament-nav";
import { useCall } from "./use-call";
import { Winnings } from "./winnings";

const DAY = 86_400;

/** Settling is on two pages because it finishes both a result and a refund. */
const PAGES_WITH: Record<Move, TournamentPage[]> = {
  checkIn: ["register"],
  start: ["prize"],
  cancel: ["prize"],
  refund: ["prize"],
  objectToRefund: ["prize"],
  postResult: ["result"],
  rule: ["result"],
  sign: ["result"],
  objectToResult: ["result"],
  settle: ["prize", "result"],
};

/** Everything the person signed in can do from this page, with what each one means. */
export function Moves({ page }: { page: TournamentPage }) {
  const { tournament, serverNow } = useTournament();
  const { signer } = useSigner();
  const now = useNow(serverNow);
  const { send, busy, outcome } = useCall();
  const [latest, setLatest] = useState<Move>();
  const { id, teams, state } = tournament;
  const isOver = state === "Paid" || state === "Refunded" || state === "Cancelled";

  if (isExample(id) && roleOf(tournament, signer?.address) === "visitor") {
    return (
      <MoveText text="This is an example, so its roles are taken. To play every part yourself, lock a test prize.">
        <Link href="/new" className="button">
          Lock a test prize
        </Link>
      </MoveText>
    );
  }
  if (!signer) {
    if (isOver) return null;
    return (
      <MoveText text="Organiser, referee or captain? Sign in to see what you can do here.">
        <AccountButton />
      </MoveText>
    );
  }

  const { address } = signer;
  const allMoves = movesFor(tournament, address, now);
  const moves = allMoves.filter((move) => PAGES_WITH[move].includes(page));
  const elsewhere = moves.length === 0 ? allMoves[0] && PAGES_WITH[allMoves[0]][0] : undefined;
  const sendAs = (move: Move): typeof send => {
    return (...call) => {
      setLatest(move);
      return send(...call);
    };
  };
  const button = (label: string, action: () => void, main = true) => (
    <button
      type="button"
      className={main ? "button button-main" : "button"}
      disabled={!!busy}
      onClick={action}
    >
      {busy ?? label}
    </button>
  );

  const first = tournament.first ?? 0;
  const second = tournament.second ?? 0;
  const refundWait = describeDuration(Math.max(DAY, tournament.objectionSecs));
  // A winner's account can refuse its share, so none of these may promise that everyone was paid.
  const settling = {
    Posted: ["Complete the payment", "The money can only go to the two winners.", "The result is settled."],
    RefundPending: ["Complete the refund", "The money can only go back to the organiser.", "The prize went back."],
    PaymentDue: ["Try the payment again", "The money can only go to the winner who is owed it.", "That payment went through."],
  }[state as string];

  const content: Partial<Record<Move, ReactNode>> = {
    start: (
      <div className="grid justify-items-start gap-3">
        <Summary
          rows={[
            ["Prize", `${formatXlm(tournament.amount)} test XLM`],
            ["Teams on the list", String(teams.length)],
          ]}
        />
        <p>
          You’re signing the list of teams below. After this nobody can join, and you can’t cancel and take
          the prize back. This can’t be undone.
        </p>
        {button("Start the tournament", () =>
          sendAs("start")(
            { method: "start", args: { id, list_hash: fromHex(tournament.listHash) } },
            "Started.",
            `Yes, start with ${teams.length} teams`,
          ),
        )}
      </div>
    ),
    cancel: (
      <MoveText text="You can still call it off. The whole prize comes back to you, and this tournament is closed for good.">
        {button(
          "Cancel and take the prize back",
          () =>
            sendAs("cancel")(
              { method: "cancel", args: { id } },
              "Cancelled, and the prize is back with you.",
              "Yes, cancel it for good",
            ),
          false,
        )}
      </MoveText>
    ),
    refund: (
      <MoveText
        text={`The result is overdue. A refund waits ${refundWait}, and any captain can stop it for good.`}
      >
        {button("Ask for a refund", () =>
          sendAs("refund")({ method: "refund", args: { id } }, "Refund asked for."),
        )}
      </MoveText>
    ),
    objectToRefund: (
      <MoveText text="This ends refunds here for good, so the prize can only go to the winners the referee posts.">
        {button("Stop the refund", () =>
          sendAs("objectToRefund")(
            { method: "object", args: { id, by: address, against: { tag: "Refund" } } },
            "The refund is stopped.",
          ),
        )}
      </MoveText>
    ),
    postResult: (
      <ResultForm
        tournament={tournament}
        busy={busy}
        label="Post the result"
        help={`Captains then have ${describeDuration(tournament.objectionSecs)} to object. It pays sooner if both finalists sign.`}
        onPost={(first, second) =>
          sendAs("postResult")(
            { method: "post_result", args: { id, by: address, first, second, is_ruling: false } },
            "Result posted.",
          )
        }
      />
    ),
    rule: (
      <ResultForm
        tournament={tournament}
        busy={busy}
        label="Post the final ruling"
        help="This pays at once. Nobody can object to it, and it can’t be undone."
        start={{ first, second }}
        onPost={(first, second) =>
          sendAs("rule")(
            { method: "post_result", args: { id, by: address, first, second, is_ruling: true } },
            "Your final ruling is posted.",
            "Yes, pay them now",
          )
        }
      />
    ),
    sign: (
      <div className="grid justify-items-start gap-3">
        <Winnings tournament={tournament} first={first} second={second} />
        <p>
          Sign if this is right. Once both captains sign, the contract pays these amounts at once. This
          can’t be undone.
        </p>
        {button("Sign this result", () =>
          sendAs("sign")(
            { method: "sign", args: { id, captain: address, first, second } },
            "You signed the result.",
            "Yes, this result is right",
          ),
        )}
      </div>
    ),
    objectToResult: (
      <MoveText text="Objecting stops the payment. The referee then posts a final ruling, which pays at once.">
        {button(
          "Object to this result",
          () =>
            sendAs("objectToResult")(
              { method: "object", args: { id, by: address, against: { tag: "Result" } } },
              "You objected. The payment is on hold.",
              "Yes, object to it",
            ),
          false,
        )}
      </MoveText>
    ),
    settle: settling && (
      <MoveText text={`Anyone can do this. ${settling[1]}`}>
        {button(settling[0]!, () => sendAs("settle")({ method: "settle", args: { id } }, settling[2]!))}
      </MoveText>
    ),
  };

  return (
    <div className="grid gap-6">
      <p>
        {describeRole(tournament, address, allMoves.length > 0 || isOver)}{" "}
        {elsewhere && (
          <>
            Your next step is on{" "}
            <Link href={`/t/${id}${TOURNAMENT_PAGES[elsewhere].path}`}>{NEXT_STEP[elsewhere]}</Link>.
          </>
        )}
      </p>
      {page === "prize" && state === "Open" && address === tournament.organiser && (
        <MoveText text="Send the captains their link. They show the referee a code, and the referee checks them in.">
          <CopyLink path={`/t/${id}/register`} />
          {signer.kind === "test" && (
            <p>
              Playing every part yourself? <Link href={`/t/${id}/register`}>Open that page</Link>, then use
              the button at the top to switch to a captain, and later to the referee.
            </p>
          )}
        </MoveText>
      )}
      {moves.map((move) => (
        // While one is being confirmed the others step aside, so it's clear which one "Yes" is about.
        <div key={move} hidden={!!busy && move !== latest}>
          {content[move]}
        </div>
      ))}
      {outcome}
    </div>
  );
}

const NEXT_STEP: Record<TournamentPage, string> = {
  prize: "the prize page",
  register: "the registration page",
  result: "the result page",
};

function MoveText({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="grid justify-items-start gap-3">
      <p>{text}</p>
      {children}
    </div>
  );
}

function describeRole(tournament: Tournament, address: string, hasMoves: boolean): string {
  const role = roleOf(tournament, address);
  if (role === "visitor") {
    return hasMoves
      ? "You have no part in this tournament."
      : "You have no part in this tournament, so you can only look.";
  }
  const team = tournament.teams[captainIndex(tournament, address)];
  const who = role === "captain" ? `You’re the captain of ${team?.name}.` : `You’re the ${role}.`;
  return hasMoves ? who : `${who} There’s nothing for you to do here right now.`;
}
