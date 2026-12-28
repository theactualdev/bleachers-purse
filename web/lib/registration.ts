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

/** Whether it's an address at all. They have a checksum, so this catches typing mistakes. */
export const isAccountAddress = (text: string) =>
  StrKey.isValidEd25519PublicKey(text) || StrKey.isValidContract(text);
