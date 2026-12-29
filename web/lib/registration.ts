// A captain's details travel from their phone to the referee's in a link, shown as a QR code. They
// sit after the "#", so they are never sent to the website's server.
import { StrKey } from "@stellar/stellar-sdk";
import type { Team } from "./tournament";

export function registrationLink(page: string, team: Team): string {
  const details = new URLSearchParams({
    team: team.name,
    captain: team.captainName,
    account: team.captain,
  });
  return `${page.split("#")[0]}#${details}`;
}

export function readRegistration(hash: string): Team | undefined {
  const details = new URLSearchParams(hash.replace(/^#/, ""));
  const name = details.get("team");
  const captainName = details.get("captain");
  const captain = details.get("account");
  if (!name || !captainName || !captain || !isAccountAddress(captain)) return undefined;
  return { name, captainName, captain };
}

type Scan = { team: Team; problem?: undefined } | { team?: undefined; problem: string };

/** What a referee scanned. Anyone can make a code, so only this tournament's check-in codes count. */
export function readScan(text: string, tournamentId: number): Scan {
  const url = URL.parse(text);
  const id = url && /^\/t\/(\d+)\/register$/.exec(url.pathname)?.[1];
  const team = url && readRegistration(url.hash);
  if (!id || !team) {
    return { problem: "That isn’t a check-in code. Ask the captain to show the one on this tournament’s page." };
  }
  if (Number(id) !== tournamentId) {
    return { problem: "That code is for another tournament. Ask the captain to open the link to this one." };
  }
  return { team };
}

/** Whether it's an address at all. They have a checksum, so this catches typing mistakes. */
export const isAccountAddress = (text: string) =>
  StrKey.isValidEd25519PublicKey(text) || StrKey.isValidContract(text);
