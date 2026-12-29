"use client";

import { accountUrl } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import { LIMITS } from "@/lib/tournament";
import { useTournament } from "./live-tournament";

export function Teams() {
  const { teams, state } = useTournament().tournament;
  const count = teams.length;
  return (
    <section aria-labelledby="teams" className="grid content-start gap-4">
      <h2 id="teams">{count === 1 ? "1 team" : `${count} teams`}</h2>
      {count === 0 ? (
        <p>
          {state === "Open"
            ? `Nobody has checked in yet. It takes at least two teams to start, and up to ${LIMITS.teams} can play.`
            : "Nobody had checked in when the organiser called it off."}
        </p>
      ) : (
        <>
          <p>
            {state === "Open"
              ? "The referee has checked these captains in. More can join until the organiser starts."
              : "The organiser signed this exact list to start. Nobody can be added or swapped."}
          </p>
          <table className="w-full text-left">
            <thead>
              <tr className="border-field border-b">
                <th className="py-2 pr-4">Team</th>
                <th className="py-2 pr-4 max-sm:hidden">Captain</th>
                <th className="py-2">Prize account</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((team) => (
                <tr key={team.captain} className="border-line border-b align-top">
                  <td className="py-2.5 pr-4">
                    <span className="font-bold">{team.name}</span>
                    <span className="block sm:hidden">{team.captainName}</span>
                  </td>
                  <td className="py-2.5 pr-4 max-sm:hidden">{team.captainName}</td>
                  <td className="whitespace-nowrap">
                    <AddressLink address={team.captain} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

export function AddressLink({ address }: { address: string }) {
  return (
    <a className="tap" href={accountUrl(address)} title={address} target="_blank" rel="noreferrer">
      {shortAddress(address)}
    </a>
  );
}
