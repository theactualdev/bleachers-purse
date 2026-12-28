# Bleachers Purse: design (v2)

**For:** Stellar Hacks: Full Orbit. Closes Tuesday 29 December 2026, 21:00 Nigerian time (20:00 UTC).
**Status:** v1 was reviewed by Olayinka on 28 December and cut down. This version applies that review, and the
fixes from an AI review of the contract code the same day. It has not been audited.

## 1. What it is and why

Amateur tournament winners often don't get paid. The organiser promises prize money that may not
exist, and nobody can check until it's too late.

Bleachers Purse lets an organiser lock the prize money where everyone can see it. Once the tournament
starts, the organiser can't take it back quietly, and the contract pays the winners.

**The one claim everything must prove:** once a tournament has started, the organiser can't pull the
prize and a loser can't pay themselves.

| Person | What they do |
|---|---|
| Organiser | Locks the purse, signs the team list to start |
| Referee | Checks teams in face to face, posts the result |
| Captain | Shows a QR code to check in, signs the result, gets paid |
| Anyone | Sees the purse, teams and result without signing in |

## 2. Decisions

**Olayinka's**
- Prize money for tournaments, linked to Bleachers. The referee checks captains in.
- Nine contract functions. A contract that provably works beats a bigger one that half works.
- XLM only. USDC is next.
- Wallets by default. Fingerprint signing is a Tuesday stretch with a hard stop. (Done on Monday night, for
  captains.)
- Four pages. Bleachers is a link only. The demo has two scenarios.
- Kill switch at 03:00 (section 8).

**The builder's, to close gaps the smaller contract would leave**
- After an objection to a result, the referee's next post is **final** and pays at once. If it could be
  objected to again, one sore loser could freeze the money for ever.
- An objection to a refund **ends refunds for that tournament**. Otherwise the organiser could ask again
  every 24 hours until the captains missed one.
- One or two paid places only. With more, the instant payout could cheat third place.
- Each share must be at least 10 XLM, so a payment can't fail for being too small to open an account.
- `check_in` carries the captain's details, so captains need no separate registration transaction.

**Added after the contract review.** The first version could be frozen: a captain can make their own account
refuse XLM, and that blocked the other winner's prize too. It was confirmed on testnet, then fixed.
- **Each winner is paid separately.** If one account refuses, the other is still paid, and the refused share
  stays locked for that captain until anyone runs `settle` again.
- **The referee says whether a post is the first or the ruling.** Otherwise a first post sent twice could land
  after an objection and count as the final ruling.
- **An objection says what it's against.** Otherwise one meant for a refund could freeze a result that had just
  replaced it.

**Approaches considered:** a separate app with fingerprint signing (now the stretch), a separate app with
wallets (**chosen**), and a feature inside Bleachers (rejected: judges would need its whole database).

## 3. The rules

The contract enforces all of these.

1. **Create.** The organiser sets the name, a Bleachers link (optional), the referee, the amount in XLM,
   first place's share (50% to 100%; second gets the rest), "result due", and the objection period. The
   purse is locked in the same transaction. Nothing can be edited afterwards.
   - "Result due" is in the future and at most 60 days away.
   - The objection period is 60 seconds to 7 days. The app suggests 24 hours and warns under 12.
2. **Check in.** The referee adds a team: team name, captain's name, and the captain's address, which is
   also where they're paid. Up to 32 teams. No captain twice.
3. **Start.** The organiser signs a hash of the exact team list. If the list has changed since they read
   it, starting fails. It needs at least two teams. After this the list is final.
4. **Cancel.** Before the start, the organiser can cancel and get the purse back. After it, never. The page
   tells teams not to play until it says **Started**.
5. **Post the result.** Only the referee, naming first and second place, and saying whether this is the first
   post or the ruling after an objection. The wrong one is refused.
6. **Sign.** The captains named first and second can each sign that exact result. When both have, it pays
   immediately. The referee's post is the third signature.
7. **Settle.** If the objection period ends with no objection, anyone can complete the payout. If a winner's
   account refused its payment, anyone can try again with `settle`. Nobody can send that share elsewhere.
8. **Object.** During the period, any checked-in captain or the organiser can object to a result. The money
   freezes until the referee posts again. That second post is the ruling: final, and paid at once. An
   objection names what it's against, a result or a refund, and is refused if that has changed.
9. **Refund.** If "result due" passes with no result posted, the organiser can ask for a refund. It waits
   24 hours, or the objection period if longer, then anyone can complete it with `settle`.
   - Any checked-in captain can object. That ends refunds for this tournament for good.
   - If the referee posts a result before the refund is completed, the result replaces it, even if the
     refund's wait has already ended.
   - A result posted after a refund was blocked is still a first post, with a normal objection period.

Organiser, referee and captains must all have different addresses.

## 4. Limits the README must state

**Main limit:** the software proves which key signed, not who a person is. The referee makes that link and
has the final word, so a dishonest referee working with a team can still send the money to the wrong place.

**Not yet enforced**

| Missing | What it means today |
|---|---|
| A way out if the referee disappears | After an objection, the money stays frozen until the referee posts. If they never do, it is stuck |
| Captains posting a result themselves | Only the referee can. If they don't, captains can block a refund but can't get paid |
| Changing a captain's address | A captain who loses their key before being paid loses the prize. If their account can't take the money, it stays locked until it can |
| Removing a team checked in by mistake | The organiser has to cancel and create again |
| More than two paid places | One or two only |
| USDC | XLM only; USDC next |
| Results checked against Bleachers | The page links to the competition; the contract doesn't read it |
| ID checks | None, on purpose |

## 5. The contract

One deployed contract holds every tournament. **No admin, no upgrades.** A bug means a new deployment and a
new contract ID, so the ID lives in one setting shared by the app and the demo.

| Function | Who signs |
|---|---|
| `create` | Organiser |
| `check_in` | Referee |
| `start` | Organiser |
| `cancel` | Organiser |
| `post_result` | Referee |
| `sign` | Captain named first or second |
| `object` | Checked-in captain, or organiser (results only) |
| `refund` | Organiser |
| `settle` | Anyone |

Plus read-only functions for a tournament, its teams and its list hash.

**States**

```
Open --start--> Started --post--> Posted --both sign, or time passes--> Paid
 |                 |  ^              |
 cancel            |  |              object --> Frozen --referee posts again--> Paid
 v                 |  |
Cancelled          |  object (no more refunds)
                   |  |
                   +--refund--> RefundPending --time passes--> Refunded
                                     |
                                     +--referee posts--> Posted
```

Any payout goes to `PaymentDue` instead of `Paid` if a winner's account refuses its share. `settle` tries
again, and moves it to `Paid` once both have their money.

- Every rule has a named error, such as `AlreadyStarted` or `NotReferee`, because the demo and the pages
  show them. A missing signature or too little XLM is refused by Stellar itself, with its own error.
- Shares round down; the remainder goes to first place. Everything paid or refunded adds up to the purse.
- Every change emits an event.
- Tournament data is kept in persistent storage and renewed on every change.
- The XLM token address is fixed at deployment.

## 6. The app

Next.js, TypeScript, Tailwind. No database: pages read Stellar directly.

| Page | Does |
|---|---|
| `/new` | Organiser creates a tournament and locks the purse |
| `/t/[id]` | Public view. Organiser also sees Start, Cancel and Refund when connected |
| `/t/[id]/register` | Captain enters names and shows a QR code. The QR opens this same page with the details filled in; a connected referee sees Check in |
| `/t/[id]/result` | Referee posts; captains sign or object; anyone settles |

`/` goes to a live example tournament.

- **Signing** sits behind one shared interface, with Stellar Wallets Kit first. Fingerprint signing can be
  added later without changing pages.
- **Phones:** browser-extension wallets don't work in a phone's normal browser. Find out which supported
  wallets do before promising the QR step works on a phone, and say in the README what was tested.
- **Bleachers link:** only shown as a link if it points to `bleacherss.vercel.app`, so the page can't be used
  to send people to a fake site.
- **Privacy:** before check-in, tell captains that the names are public and permanent.
- **Words:** plain language. Before the start: "Not started. The organiser can still call this off, so don't
  play yet."

## 7. The demo command

`npm run demo` needs only Node and the internet. It makes throwaway accounts, funds them with free test XLM
and prints a link for each transaction.

1. **Fast path:** create, check in, start, referee and both finalists sign, winners paid. Shows balances
   before and after.
2. **Blocked:** after the start, the organiser tries to take the purse back and a losing captain tries to pay
   themselves. Both fail with named errors, and the purse is unchanged.

If there's time on Tuesday afternoon: a disputed result, and one that pays when the period runs out.

## 8. Schedule

| When (Nigerian time) | Done means |
|---|---|
| Monday night | Tools working, nine functions tested, contract on testnet, demo passing |
| **Tuesday 03:00** | **Kill switch.** If the contract isn't deployed and the demo isn't passing, Tuesday becomes contract, demo, a read-only public page and an honest README. No wallet screens |
| Tuesday 09:00 | Start the four pages with wallet signing; live at `bleachers-purse.vercel.app` |
| Tuesday 12:00 | Try fingerprint signing, only if the contract and demo are done. Hard stop at 14:00 |
| Tuesday 15:00 | Features stop. Fresh clone, README with contract ID and transactions |
| Tuesday 18:00 | Submitted |

## 9. Testing

- A contract test for each rule, including wrong person, wrong time and wrong state.
- A test for each gap closed in section 2.
- A randomised test that the money always adds up.
- On testnet: paying accounts that don't exist, and paying a winner while the runner-up's account refuses
  its share.
- Break the contract's rules one at a time, and check that a test fails each time.
- A fresh clone, following the README exactly, before submitting.

## 10. What gets submitted

A public MIT-licensed repo with the contract, demo, app and tests; a README with the contract ID, example
transactions, section 4 in full, and what existed before (Bleachers) versus what is new (everything here);
an `AGENTS.md`; and a live link. No claim to be the first: similar gaming prize projects exist on Stellar,
including GGG and Stellar Splash.

**Needed from Olayinka:** register on DoraHacks, submit the entry, and an organiser's quote if possible.

## 11. Versions

Testnet reported protocol 30 when asked on 28 December. The Stellar CLI and SDK versions are to be confirmed
from the installed tools and recorded in the README.
