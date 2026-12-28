// What a tournament is, and what each person may do next. The contract enforces every rule; these
// copies only decide which buttons and explanations to show.

export const LIMITS = {
  teams: 32,
  nameBytes: 64,
  linkBytes: 200,
  minShareXlm: 10,
  maxDueDays: 60,
} as const;

export type State =
  | "Open"
  | "Started"
  | "Posted"
  | "Frozen"
  | "RefundPending"
  | "PaymentDue"
  | "Paid"
  | "Refunded"
  | "Cancelled";

export interface Team {
  name: string;
  captainName: string;
  captain: string;
}

export interface Tournament {
  id: number;
  name: string;
  link: string;
  organiser: string;
  referee: string;
  /** In stroops. One XLM is 10,000,000 stroops. */
  amount: bigint;
  firstBps: number;
  /** Times are in seconds, as on the ledger. */
  resultDue: number;
  objectionSecs: number;
  settlesAt: number;
  state: State;
  first?: number;
  second?: number;
  firstSigned: boolean;
  secondSigned: boolean;
  firstPaid: boolean;
  secondPaid: boolean;
  refundsEnded: boolean;
  teams: Team[];
  /** SHA-256 of exactly the teams above, in hex. The organiser signs this to start. */
  listHash: string;
}

export type Role = "organiser" | "referee" | "captain" | "visitor";

export type Move =
  | "checkIn"
  | "start"
  | "cancel"
  | "refund"
  | "objectToRefund"
  | "postResult"
  | "rule"
  | "sign"
  | "objectToResult"
  | "settle";

const WHOLE_BPS = 10_000n;
const STROOPS = 10_000_000n;

/** First and second place's money. Second rounds down and first gets the rest, as in the contract. */
export function shares(amount: bigint, firstBps: number): { first: bigint; second: bigint } {
  const second = (amount * (WHOLE_BPS - BigInt(firstBps))) / WHOLE_BPS;
  return { first: amount - second, second };
}

/** "12.5" XLM to stroops, or undefined if it isn't an amount of XLM. */
export function parseXlm(text: string): bigint | undefined {
  const match = /^(\d{1,12})(?:\.(\d{1,7}))?$/.exec(text.trim());
  if (!match) return undefined;
  return BigInt(match[1]!) * STROOPS + BigInt((match[2] ?? "").padEnd(7, "0"));
}

export function formatXlm(stroops: bigint): string {
  const whole = (stroops / STROOPS).toLocaleString("en-GB");
  const part = (stroops % STROOPS).toString().padStart(7, "0").replace(/0+$/, "");
  return part ? `${whole}.${part}` : whole;
}

export const byteLength = (text: string) => new TextEncoder().encode(text).length;

export function isValidName(name: string): boolean {
  return name.length > 0 && byteLength(name) <= LIMITS.nameBytes;
}

export function captainIndex(tournament: Tournament, address: string | undefined): number {
  return tournament.teams.findIndex((team) => team.captain === address);
}

export function roleOf(tournament: Tournament, address: string | undefined): Role {
  if (address === tournament.organiser) return "organiser";
  if (address === tournament.referee) return "referee";
  return captainIndex(tournament, address) >= 0 ? "captain" : "visitor";
}

/** Everything this person could do right now that the contract would allow. */
export function movesFor(tournament: Tournament, address: string | undefined, now: number): Move[] {
  const { state, settlesAt, resultDue } = tournament;
  const role = roleOf(tournament, address);
  const waitIsOver = now >= settlesAt;
  const moves: Move[] = [];
  const allow = (move: Move, when: boolean) => when && moves.push(move);

  if (role === "organiser") {
    allow("start", state === "Open" && tournament.teams.length >= 2 && now < resultDue);
    allow("cancel", state === "Open");
    allow("refund", state === "Started" && !tournament.refundsEnded && now >= resultDue);
  }
  if (role === "referee") {
    allow("checkIn", state === "Open" && tournament.teams.length < LIMITS.teams);
    allow("postResult", state === "Started" || state === "RefundPending");
    allow("rule", state === "Frozen");
  }
  if (role === "captain") {
    const index = captainIndex(tournament, address);
    const hasToSign =
      (index === tournament.first && !tournament.firstSigned) ||
      (index === tournament.second && !tournament.secondSigned);
    allow("sign", state === "Posted" && hasToSign);
    allow("objectToRefund", state === "RefundPending" && !waitIsOver);
  }
  if (role === "captain" || role === "organiser") {
    allow("objectToResult", state === "Posted" && !waitIsOver);
  }
  const canSettle = state === "Posted" || state === "RefundPending" || state === "PaymentDue";
  allow("settle", address !== undefined && canSettle && waitIsOver);
  return moves;
}

/** The state in a word or two, and what it means for the money. */
export function explain(tournament: Tournament, now: number): { title: string; meaning: string } {
  const waitIsOver = now >= tournament.settlesAt;
  switch (tournament.state) {
    case "Open":
      return now >= tournament.resultDue
        ? {
            title: "Never started",
            meaning: "The result was due before it started, so it can only be cancelled now.",
          }
        : {
            title: "Not started",
            meaning: "The organiser can still call this off, so don’t play yet.",
          };
    case "Started":
      if (now < tournament.resultDue) {
        return {
          title: "Started",
          meaning: "The prize is locked for the winners. The organiser can’t take it back.",
        };
      }
      return {
        title: "Result overdue",
        meaning: tournament.refundsEnded
          ? "A captain stopped the refund, so the prize can only go to winners. The referee still has to post the result."
          : "The referee can still post the result. The organiser can ask for a refund, and any captain can stop it.",
      };
    case "Posted":
      return waitIsOver
        ? { title: "Ready to pay", meaning: "Nobody objected in time. Anyone can complete the payment." }
        : {
            title: "Result posted",
            meaning: "It pays as soon as both captains sign, or when the time to object runs out.",
          };
    case "Frozen":
      return {
        title: "On hold",
        meaning: "Someone objected to the result. The referee’s next post is final and pays at once.",
      };
    case "RefundPending":
      return waitIsOver
        ? { title: "Refund ready", meaning: "No captain objected in time. Anyone can complete the refund." }
        : {
            title: "Refund asked for",
            meaning: "The organiser wants the prize back. Any captain can stop that for good.",
          };
    case "PaymentDue":
      return {
        title: "Part paid",
        meaning: "One winner’s account refused its payment. The money stays locked for them until it can be paid.",
      };
    case "Paid":
      return { title: "Paid", meaning: "The winners have their money." };
    case "Refunded":
      return { title: "Refunded", meaning: "No result was posted and no captain objected, so the prize went back." };
    case "Cancelled":
      return { title: "Cancelled", meaning: "The organiser called it off before the start and took the prize back." };
  }
}
