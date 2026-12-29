"use client";

import { timeLeft } from "@/lib/format";
import { explain } from "@/lib/tournament";
import { LocalTime, useNow } from "./clock";
import { useTournament } from "./live-tournament";

/** What's going on, and what it means for the money. */
export function Status() {
  const { tournament, serverNow } = useTournament();
  const now = useNow(serverNow);
  const { title, meaning } = explain(tournament, now);
  const { settlesAt } = tournament;
  return (
    <div className="grid gap-1">
      <p className="font-display text-3xl leading-tight font-extrabold">{title}</p>
      <p className="text-lg">{meaning}</p>
      {settlesAt > now && (
        <p className="text-muted">
          Time to object: {timeLeft(settlesAt - now)} left, until <LocalTime seconds={settlesAt} />.
        </p>
      )}
    </div>
  );
}

/** Who the referee named. Once it's paid, the status says so with what each team got. */
export function Result() {
  const { first, second, state, teams } = useTournament().tournament;
  if (state === "Paid") return null;
  if (first === undefined || second === undefined) {
    return <p className="text-lg">No result has been posted. Only the referee can post one.</p>;
  }
  return (
    <p className="text-lg">
      {state === "Frozen" && "In dispute: "}
      <strong>{teams[first]?.name}</strong> came first and <strong>{teams[second]?.name}</strong> came
      second.
    </p>
  );
}
