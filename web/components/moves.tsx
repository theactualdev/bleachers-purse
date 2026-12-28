"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { describeDuration } from "@/lib/format";
import { fromHex } from "@/lib/purse";
import { captainIndex, movesFor, roleOf, type Move, type Tournament } from "@/lib/tournament";
import { AccountButton } from "./account-button";
import { useNow } from "./clock";
import { useTournament } from "./live-tournament";
import { CopyLink } from "./registration";
import { ResultForm } from "./result-form";
import { useSigner } from "./signer-provider";
import { TOURNAMENT_PAGES, type TournamentPage } from "./tournament-nav";
import { useCall } from "./use-call";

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

/** Everything the connected person can do from this page, with what each one means. */
export function Moves({ page }: { page: TournamentPage }) {
  const { tournament, serverNow } = useTournament();
  const { signer } = useSigner();
  const now = useNow(serverNow);
  const { send, busy, outcome } = useCall();
  const { id, teams, state } = tournament;
  const isOver = state === "Paid" || state === "Refunded" || state === "Cancelled";

  if (!signer) {
    if (isOver) return null;
    return (
      <div className="flex flex-wrap items-center gap-4">
        <AccountButton />
        <p>Organiser, referee or captain? Connect to see what you can do here.</p>
      </div>
    );
  }

  const { address } = signer;
  const allMoves = movesFor(tournament, address, now);
  const moves = allMoves.filter((move) => PAGES_WITH[move].includes(page));
  const elsewhere = moves.length === 0 ? allMoves[0] && PAGES_WITH[allMoves[0]][0] : undefined;
  const button = (label: string, action: () => void, main = true) => (
    <button
      type="button"
      className={main ? "button button-main" : "button"}
      disabled={busy}
      onClick={action}
    >
      {busy ? "Sending…" : label}
    </button>
  );

  const first = tournament.first ?? 0;
  const second = tournament.second ?? 0;
  const refundWait = describeDuration(Math.max(DAY, tournament.objectionSecs));
  const settling = {
    Posted: ["Complete the payment", "The money can only go to the two winners.", "The winners are paid."],
    RefundPending: ["Complete the refund", "The money can only go back to the organiser.", "The prize went back."],
    PaymentDue: ["Try the payment again", "The money can only go to the winner who is owed it.", "Payment complete."],
  }[state as string];

  const content: Partial<Record<Move, ReactNode>> = {
    start: (
      <MoveText
        text={`You’re signing this exact list of ${teams.length} teams. After this nobody can join, and you can’t cancel or take the prize back.`}
      >
        {button("Start the tournament", () =>
          send({ method: "start", args: { id, list_hash: fromHex(tournament.listHash) } }, "Started."),
        )}
      </MoveText>
    ),
    cancel: (
      <MoveText text="You can still call it off. The whole prize comes back to you, and this tournament is closed for good.">
        {button(
          "Cancel and take the prize back",
          () => send({ method: "cancel", args: { id } }, "Cancelled, and the prize is back with you."),
          false,
        )}
      </MoveText>
    ),
    refund: (
      <MoveText
        text={`The result is overdue. A refund waits ${refundWait}, and any captain can stop it for good.`}
      >
        {button("Ask for a refund", () =>
          send({ method: "refund", args: { id } }, "Refund asked for."),
        )}
      </MoveText>
    ),
    objectToRefund: (
      <MoveText text="This ends refunds here for good, so the prize can only go to the winners the referee posts.">
        {button("Stop the refund", () =>
          send(
            { method: "object", args: { id, by: address, against: { tag: "Refund" } } },
            "The refund is stopped.",
          ),
        )}
      </MoveText>
    ),
    postResult: (
      <ResultForm
        teams={teams}
        busy={busy}
        label="Post the result"
        help={`Captains then have ${describeDuration(tournament.objectionSecs)} to object. It pays sooner if both finalists sign.`}
        onPost={(first, second) =>
          send(
            { method: "post_result", args: { id, by: address, first, second, is_ruling: false } },
            "Result posted.",
          )
        }
      />
    ),
    rule: (
      <ResultForm
        teams={teams}
        busy={busy}
        label="Post the final ruling"
        help="This pays the two winners at once. Nobody can object to it, and it can’t be undone."
        start={{ first, second }}
        onPost={(first, second) =>
          send(
            { method: "post_result", args: { id, by: address, first, second, is_ruling: true } },
            "Ruling posted, and the winners are paid.",
          )
        }
      />
    ),
    sign: (
      <MoveText
        text={`You agree that ${teams[first]?.name} came first and ${teams[second]?.name} came second. Once both captains sign, it pays at once.`}
      >
        {button("Sign this result", () =>
          send({ method: "sign", args: { id, captain: address, first, second } }, "You signed the result."),
        )}
      </MoveText>
    ),
    objectToResult: (
      <MoveText text="Objecting stops the payment. The referee then posts a final ruling, which pays at once.">
        {button(
          "Object to this result",
          () =>
            send(
              { method: "object", args: { id, by: address, against: { tag: "Result" } } },
              "You objected. The payment is on hold.",
            ),
          false,
        )}
      </MoveText>
    ),
    settle: settling && (
      <MoveText text={`Anyone can do this. ${settling[1]}`}>
        {button(settling[0]!, () => send({ method: "settle", args: { id } }, settling[2]!))}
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
        </MoveText>
      )}
      {moves.map((move) => (
        <div key={move}>{content[move]}</div>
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
