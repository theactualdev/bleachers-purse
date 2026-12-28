// Checks and converts what an organiser types into what the contract takes.
import { BLEACHERS_HOST } from "./config.ts";
import type { PurseCalls } from "./purse.ts";
import { isAccountAddress } from "./registration.ts";
import { byteLength, formatXlm, isValidName, LIMITS, parseXlm, shares } from "./tournament.ts";

const MIN_SHARE = parseXlm(String(LIMITS.minShareXlm))!;
const MAX_DUE_SECS = LIMITS.maxDueDays * 86_400;

export interface Draft {
  name: string;
  link: string;
  prize: string;
  /** First place's share, as a whole percentage. */
  firstShare: string;
  referee: string;
  /** From a date and time input, in the organiser's own time zone. */
  resultDue: string;
  objectionSecs: string;
}

export type DraftErrors = Partial<Record<keyof Draft, string>>;
type Details = PurseCalls["create"]["details"];

export function checkDraft(
  draft: Draft,
  organiser: string | undefined,
  now: number,
): { errors: DraftErrors; details?: Details } {
  const errors: DraftErrors = {};
  const name = draft.name.trim();
  const link = draft.link.trim();
  const referee = draft.referee.trim();
  const amount = parseXlm(draft.prize);
  const firstBps = Number(draft.firstShare) * 100;
  const resultDue = Math.floor(new Date(draft.resultDue).getTime() / 1000);

  if (!name) errors.name = "Enter the tournament’s name.";
  else if (!isValidName(name)) errors.name = "That’s too long. Use a shorter name.";

  if (link && !isBleachersLink(link)) errors.link = `Use a link that starts with https://${BLEACHERS_HOST}`;
  else if (byteLength(link) > LIMITS.linkBytes) errors.link = "That link is too long.";

  if (amount === undefined || amount === 0n) {
    errors.prize = "Enter an amount of XLM, such as 100.";
  } else {
    const { first, second } = shares(amount, firstBps);
    const smallest = second > 0n && second < first ? second : first;
    if (smallest < MIN_SHARE) {
      errors.prize = `Each winner must get at least ${LIMITS.minShareXlm} XLM. This gives someone ${formatXlm(smallest)}.`;
    }
  }

  if (!referee) {
    errors.referee = "Enter the referee’s Stellar address. It starts with G and has 56 characters.";
  } else if (!isAccountAddress(referee)) {
    errors.referee = "That isn’t a Stellar address. It has 56 characters, so ask the referee to send it again.";
  } else if (referee === organiser) {
    errors.referee = "The referee has to be someone else. You can’t judge your own prize.";
  }

  if (Number.isNaN(resultDue)) errors.resultDue = "Choose a date and time.";
  else if (resultDue <= now) errors.resultDue = "Choose a time in the future.";
  else if (resultDue - now > MAX_DUE_SECS) errors.resultDue = `Choose a time within ${LIMITS.maxDueDays} days.`;

  if (Object.keys(errors).length > 0) return { errors };
  return {
    errors,
    details: {
      name,
      link,
      referee,
      amount: amount!,
      first_bps: firstBps,
      result_due: BigInt(resultDue),
      objection_secs: BigInt(draft.objectionSecs),
    },
  };
}

/** Anyone can write any address into a tournament, so only our own site becomes a link. */
export function isBleachersLink(text: string): boolean {
  const url = URL.parse(text);
  return url?.protocol === "https:" && url.host === BLEACHERS_HOST;
}
