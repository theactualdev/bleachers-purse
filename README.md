# Bleachers Purse

**Prize money that is locked before the tournament starts.**

Amateur tournament winners often don't get paid. The organiser promises a prize that may not exist, and
nobody can check until it's too late. Bleachers Purse has the organiser lock the prize money in a Stellar
contract where everyone can see it. Once the tournament starts, the organiser can't take it back quietly, and
the contract pays the winners.

It's for organisers of small tournaments, and the teams deciding whether to enter one. It was built for people
who run competitions on [Bleachers](https://bleacherss.vercel.app), a tournament app by the same author.

Built for Stellar Hacks: Full Orbit. **Testnet only. Not audited. Don't use it with real money.**

## How to run

You need [Node](https://nodejs.org) 22.12 or newer. No keys, wallet or setup.

```sh
npm install
npm run demo
```

This plays two tournaments on Stellar testnet with throwaway accounts, and prints a link to every
transaction so you can check them yourself. It takes about three minutes, longer on a slow
connection, and exits with code 0 only if both pass.

1. **Fast path.** The organiser locks 100 test XLM, the referee checks in four teams, the tournament starts,
   and the referee and both finalists sign the result. The winners are paid 70 and 30 at once.
2. **Blocked.** After the start, the organiser tries to take the purse back, and a losing captain tries to post
   a false result and then sign as a finalist. The contract refuses all three. These are sent to the network
   on purpose, so the refusals are on the public ledger and not just this program's word.

To run the contract's 35 tests you need [Rust](https://rustup.rs) 1.91 or newer:

```sh
cargo test
```

The first build is large and can take a while.

## On testnet

| | |
|---|---|
| Contract | [CBFQ6ARGP67ABQ7RHLUQVR3YAOO2WST4XT75RGMZQG7ZZIHBLLQ7TJEL](https://stellar.expert/explorer/testnet/contract/CBFQ6ARGP67ABQ7RHLUQVR3YAOO2WST4XT75RGMZQG7ZZIHBLLQ7TJEL) |
| Winners paid | [2b282219](https://stellar.expert/explorer/testnet/tx/2b28221965730d5d15f16ba1753d6578c3ac7cbc9e879bb5ca16479af2ede39d): 70 and 30 XLM |
| Organiser refused after the start | [7043c32d](https://stellar.expert/explorer/testnet/tx/7043c32d4d2dc8716af528f13e893838d77cb6d640f3ca20a0fdd10a276d0b3b): error 110, `AlreadyStarted` |
| Loser refused posting a result | [b001ea36](https://stellar.expert/explorer/testnet/tx/b001ea3615be68c0a811adfcf1f7b630ffc7bc55b3325cbd35b2782125d901ad): error 120, `NotReferee` |
| Loser refused signing as a finalist | [5455cd60](https://stellar.expert/explorer/testnet/tx/5455cd60a4fd0c646444d376b6c26368eb5a58b1d5c4cb893341a71c27bca18a): error 123, `NotFinalist` |
| Paid by a stranger after nobody objected | [d0753619](https://stellar.expert/explorer/testnet/tx/d07536195620d080e034ad8946a3c73591d075fdc4fbc85e776c14dec89bce47): 90 and 10 XLM |
| Winner paid although the runner-up's account refused its share | [6ed8f2c1](https://stellar.expert/explorer/testnet/tx/6ed8f2c1098e746eada0fbd1d2172eb560d84f8f51a5d1505cd239c6a97fc756): 70 XLM |
| Runner-up paid once their account could take it | [ef2b6e05](https://stellar.expert/explorer/testnet/tx/ef2b6e05f974263c304515413e9fa9b1852bfbd39a396a15e5293d7fe6e5d448): 30 XLM |

For the refused ones, open the arrow beside the call to see the contract's error number. Every number and its
meaning is in [types.rs](contracts/purse/src/types.rs).

## How it works

| Step | Who | What the contract enforces |
|---|---|---|
| Create | Organiser | The full prize is locked in the same transaction. Nothing can be edited later |
| Check in | Referee | Each team is added with its captain's address, which is where they're paid. No duplicates |
| Start | Organiser | They sign the exact team list. If it has changed since they read it, starting fails |
| Cancel | Organiser | Only before the start |
| Post result | Referee | Names first and second place, and says if it's the final ruling after an objection |
| Sign | Captains named first and second | With both signatures and the referee's post, it pays at once |
| Settle | Anyone | If nobody objects in time, anyone can complete the payout, or retry a payment a winner's account refused |
| Object | Any checked-in captain, or the organiser | Freezes the money until the referee posts again. That second post is final and pays at once |
| Refund | Organiser | Only if the result is overdue. Waits at least 24 hours, and one captain's objection ends refunds for good |

The contract has **no admin and can't be upgraded**, so nobody can change these rules or move the money,
including its author. Every rule has a named error with a plain-language reason.

**One winner can't hold up the other.** A Stellar account can refuse a payment, and its owner can make it do so on
purpose. Each winner is paid separately, so the other one still gets their money. The refused share stays
locked for that captain until their account can take it. An earlier version got this wrong. It was reproduced on
testnet and fixed before this one was deployed.

## What it doesn't protect against

**The software proves which key signed, not who a person is.** The referee makes that link by checking captains
in face to face, and has the final word on disputes. A dishonest referee working with a team, or with the
organiser, can still send the money to the wrong place.

### Not yet enforced

| Missing | What it means today |
|---|---|
| A way out if the referee disappears | After an objection to a result, the money stays frozen until the referee posts. If they never do, it is stuck for good |
| Captains posting a result themselves | Only the referee can. If they never do, captains can block a refund but can't get paid |
| Changing a captain's address | A captain who loses their key before being paid loses the prize. If their account can't take the money, it stays locked until it can |
| Removing a team checked in by mistake | The organiser has to cancel and create the tournament again |
| Splitting the purse equally if a tournament is abandoned | The money is either paid to a posted result or refunded |
| Dismissing an objection without posting again | The referee posts the same result again, and that is the ruling |
| More than two paid places | One or two only |
| Other currencies | XLM only. USDC next |
| Results checked against Bleachers | A tournament can link to its Bleachers page, but the contract doesn't read it |
| ID checks | None, on purpose |

## What's new and what isn't

Everything in this repository was written for this hackathon, from 28 December 2026. Bleachers itself is an
earlier project by the same author. It isn't included here, and nothing here depends on it.

Prize pools on Stellar aren't a new idea. What this one adds is the start: a neutral referee checks teams in, and
the organiser signs that exact list before losing the power to cancel.

## Versions

Stellar CLI 30.1.0, `soroban-sdk` 30.1.0 and `@stellar/stellar-sdk` 17.5.0, on testnet running protocol 30.

## Licence

[MIT](LICENSE)
