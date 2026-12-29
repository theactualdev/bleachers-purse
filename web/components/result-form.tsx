"use client";

import { useState, type FormEvent } from "react";
import { formatXlm, shares, type Tournament } from "@/lib/tournament";
import { Winnings } from "./winnings";

/** The referee names first and second place, and sees what each would get before posting it. */
export function ResultForm({
  tournament,
  busy,
  label,
  help,
  start,
  onPost,
}: {
  tournament: Tournament;
  /** What the button says while the result is being posted. */
  busy?: string;
  label: string;
  help: string;
  /** The result that was objected to, so a ruling can confirm it. */
  start?: { first: number; second: number };
  onPost(first: number, second: number): void;
}) {
  const [first, setFirst] = useState(start ? String(start.first) : "");
  const [second, setSecond] = useState(start ? String(start.second) : "");
  const [error, setError] = useState("");
  const { teams, amount, firstBps } = tournament;
  const share = shares(amount, firstBps);
  const isChosen = first !== "" && second !== "" && first !== second;

  function post(event: FormEvent) {
    event.preventDefault();
    if (first === "" || second === "") return setError("Choose both teams.");
    if (first === second) return setError("First and second must be different teams.");
    setError("");
    onPost(Number(first), Number(second));
  }

  const choice = (name: string, prize: bigint, value: string, change: (value: string) => void) => (
    <div className="field">
      <label htmlFor={name}>
        {name} place{prize > 0n ? ` gets ${formatXlm(prize)} test XLM` : ""}
      </label>
      <select id={name} value={value} aria-invalid={error !== ""} onChange={(e) => change(e.target.value)}>
        <option value="" disabled>
          Choose a team
        </option>
        {teams.map((team, index) => (
          <option key={team.captain} value={index}>
            {team.name}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <form onSubmit={post} noValidate className="grid gap-4">
      {choice("First", share.first, first, setFirst)}
      {choice("Second", share.second, second, setSecond)}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {isChosen && <Winnings tournament={tournament} first={Number(first)} second={Number(second)} />}
      <p>{help}</p>
      <button type="submit" className="button button-main justify-self-start" disabled={!!busy}>
        {busy ?? label}
      </button>
    </form>
  );
}
