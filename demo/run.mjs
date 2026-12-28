// npm run demo
//
// Plays two tournaments on Stellar testnet and checks the money after each one:
//   1. Fast path: everyone agrees, so the winners are paid at once.
//   2. Blocked: the organiser and a losing captain both try to take the purse, and both fail.
import assert from "node:assert/strict";
import { contractLink, newPerson, openPurse, toStroops, toXlm } from "./purse.mjs";

const PRIZE = 100;
const FIRST_SHARE = 70;
const DAY = 24 * 60 * 60;

const heading = (text) => console.log(`\n${text}\n${"-".repeat(text.length)}`);
const done = (text, link = "") => console.log(`  ok  ${text}${link && `\n      ${link}`}`);

/** Creates a tournament and checks in the teams. */
async function openTournament(purse, name, teamNames) {
  const [organiser, referee, ...captains] = await Promise.all(
    ["organiser", "referee", ...teamNames.map((team) => `${team} captain`)].map(newPerson),
  );
  done(`Made ${captains.length + 2} throwaway accounts with free test XLM`);

  const created = await purse.send(organiser, "create", {
    organiser: organiser.address,
    details: {
      name,
      link: "",
      referee: referee.address,
      amount: toStroops(PRIZE),
      first_bps: FIRST_SHARE * 100,
      result_due: BigInt(Math.floor(Date.now() / 1000) + DAY),
      objection_secs: 60n,
    },
  });
  const id = created.value;
  done(`Organiser locked ${PRIZE} XLM for "${name}" (tournament ${id})`, created.link);

  for (const [index, captain] of captains.entries()) {
    const team = {
      name: teamNames[index],
      captain_name: `Captain ${index + 1}`,
      captain: captain.address,
    };
    const { link } = await purse.send(referee, "check_in", { id, team });
    done(`Referee checked in ${team.name}`, link);
  }

  return { id, organiser, referee, captains };
}

async function start(purse, { id, organiser }) {
  const list_hash = await purse.read("list_hash", { id });
  const { link } = await purse.send(organiser, "start", { id, list_hash });
  done("Organiser signed the team list. The tournament has started", link);
}

async function fastPath(purse) {
  heading("1. Fast path: everyone agrees, so the winners are paid at once");
  const tournament = await openTournament(purse, "Harbour Cup", [
    "Harbour FC",
    "Lagoon United",
    "Creek Rovers",
    "Mainland Stars",
  ]);
  await start(purse, tournament);
  const { id, referee, captains } = tournament;
  const [first, second] = captains;
  const before = await Promise.all([first, second].map((c) => purse.balance(c.address)));

  const posted = await purse.send(referee, "post_result", {
    id,
    by: referee.address,
    first: 0,
    second: 1,
    is_ruling: false,
  });
  done("Referee posted the result: Harbour FC first, Lagoon United second", posted.link);

  const fees = [];
  for (const captain of [first, second]) {
    const signed = await purse.send(captain, "sign", {
      id,
      captain: captain.address,
      first: 0,
      second: 1,
    });
    fees.push(signed.fee);
    done(`${captain.role} signed the result`, signed.link);
  }

  const after = await Promise.all([first, second].map((c) => purse.balance(c.address)));
  // Each captain paid a small network fee to sign, so that is added back before comparing.
  const received = after.map((balance, i) => balance - before[i] + fees[i]);
  assert.deepEqual(received, [toStroops(FIRST_SHARE), toStroops(PRIZE - FIRST_SHARE)]);
  assert.equal((await purse.read("get", { id })).state.tag, "Paid");
  done(`Paid: Harbour FC got ${toXlm(received[0])} XLM, Lagoon United got ${toXlm(received[1])} XLM`);
}

async function blocked(purse) {
  heading("2. Blocked: two people try to take the purse, and both fail");
  const opened = await openTournament(purse, "Island Shield", [
    "Island Kings",
    "Bridge Athletic",
    "Ferry Town",
  ]);
  const { id, organiser, referee, captains } = opened;
  const winner = captains[0];
  const loser = captains[2];

  // Cancelling is allowed before the start, so this is the last moment to get an allowance for it.
  const toCancel = await purse.allowance(organiser, "cancel", { id });
  await start(purse, opened);
  await mustRefuse("Organiser tried to take the purse back", "AlreadyStarted", () =>
    purse.attempt(organiser, "cancel", { id }, toCancel),
  );

  const result = { id, by: referee.address, first: 0, second: 1, is_ruling: false };
  const toPost = await purse.allowance(referee, "post_result", result);
  await mustRefuse("A losing captain posted a result with their own team first", "NotReferee", () =>
    purse.attempt(
      loser,
      "post_result",
      { ...result, by: loser.address, first: 2, second: 0 },
      toPost,
    ),
  );
  const posted = await purse.send(referee, "post_result", result);
  done("Referee posted the real result: Island Kings first, Bridge Athletic second", posted.link);

  const signature = (captain) => ({ id, captain: captain.address, first: 0, second: 1 });
  const toSign = await purse.allowance(winner, "sign", signature(winner));
  await mustRefuse("The same captain tried to sign as a finalist", "NotFinalist", () =>
    purse.attempt(loser, "sign", signature(loser), toSign),
  );

  const tournament = await purse.read("get", { id });
  assert.equal(tournament.state.tag, "Posted");
  assert.equal(tournament.first_signed || tournament.second_signed, false);
  assert.equal(tournament.amount, toStroops(PRIZE));
  assert.ok((await purse.balance(purse.address)) >= toStroops(PRIZE));
  done(`The full ${PRIZE} XLM is still locked, waiting for the real winners`);
}

/** Passes only if the ledger shows our contract refusing, for exactly the reason given. */
async function mustRefuse(what, expected, attempt) {
  const { status, reason, link } = await attempt();
  assert.equal(status, "FAILED", `${what}, and it worked: ${link}`);
  assert.equal(reason.name, expected, `${what}: it failed, but not with ${expected}: ${link}`);
  done(`${what}. Refused: ${reason.name} (error ${reason.code})\n      "${reason.message}"`, link);
}

try {
  console.log("Bleachers Purse, live on Stellar testnet. This takes a few minutes.");
  const purse = await openPurse();
  console.log(`Contract: ${contractLink()}`);
  await fastPath(purse);
  await blocked(purse);
  console.log("\nBoth scenarios passed.");
} catch (error) {
  console.error(`\nThe demo did not pass.\n${error.message}`);
  console.error("If that looks like a connection problem, run it again. Each run starts fresh.");
  process.exitCode = 1;
}
