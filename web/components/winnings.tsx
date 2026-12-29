import { formatXlm, shares, type Tournament } from "@/lib/tournament";
import { Summary } from "./summary";

/** Which team would get what under a result. */
export function Winnings({
  tournament: { amount, firstBps, teams },
  first,
  second,
}: {
  tournament: Tournament;
  first: number;
  second: number;
}) {
  const share = shares(amount, firstBps);
  const prize = (stroops: bigint) => (stroops > 0n ? `${formatXlm(stroops)} test XLM` : "No prize");
  return (
    <Summary
      rows={[
        [`First: ${teams[first]?.name}`, prize(share.first)],
        [`Second: ${teams[second]?.name}`, prize(share.second)],
      ]}
    />
  );
}
