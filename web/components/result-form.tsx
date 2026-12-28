"use client";

import { useState, type FormEvent } from "react";
import type { Team } from "@/lib/tournament";

/** The referee names first and second place. */
export function ResultForm({
  teams,
  busy,
  label,
  help,
  start,
  onPost,
}: {
  teams: Team[];
  busy: boolean;
  label: string;
  help: string;
  /** The result that was objected to, so a ruling can confirm it. */
  start?: { first: number; second: number };
  onPost(first: number, second: number): void;
}) {
  const [first, setFirst] = useState(start ? String(start.first) : "");
  const [second, setSecond] = useState(start ? String(start.second) : "");
  const [error, setError] = useState("");

  function post(event: FormEvent) {
    event.preventDefault();
    if (first === "" || second === "") return setError("Choose both teams.");
    if (first === second) return setError("First and second must be different teams.");
    setError("");
    onPost(Number(first), Number(second));
  }

  const choice = (name: string, value: string, change: (value: string) => void) => (
    <div className="field">
      <label htmlFor={name}>{name} place</label>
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
      {choice("First", first, setFirst)}
      {choice("Second", second, setSecond)}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <p>{help}</p>
      <button type="submit" className="button button-main justify-self-start" disabled={busy}>
        {busy ? "Sending…" : label}
      </button>
    </form>
  );
}
