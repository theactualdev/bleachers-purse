# Purse Contract and Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tested nine-function prize purse contract on Stellar testnet, and one command that proves it.

**Architecture:** One Soroban contract holds every tournament in persistent storage and moves XLM through its
token contract. A Node script drives the deployed contract with throwaway accounts. The contract ID lives in
one committed setting that the demo and, later, the app both read.

**Tech Stack:** Rust with `soroban-sdk`, Stellar CLI, Node 22.12+, `@stellar/stellar-sdk`.

**Spec:** `docs/superpowers/specs/2026-12-28-bleachers-purse-design.md`

**Execution:** native, in this session, chosen for time. Kill switch 03:00 Tuesday.

## Global Constraints

- XLM only. No admin, no upgrade function.
- Objection period 60 seconds to 7 days. "Result due" in the future, at most 60 days away.
- Refund waits 24 hours, or the objection period if longer.
- First place's share 5,000 to 10,000 basis points. Each non-zero share at least 10 XLM (100,000,000 stroops).
- 2 to 32 teams. Names 1 to 64 bytes, link at most 200 bytes.
- Every refusal the contract decides is a named error.
- Record tool versions from the installed tools, not from memory.
- No attribution trailers in commits.

## Review Focus

1. The captain's account no longer exists when they're paid: the payout must still go through (Task 3).
2. A captain signs just as the result is replaced: the old signature must not count (Task 1).
3. Exactly at the deadline: objecting stops and settling starts at the same second (Task 1).
4. The same team or captain is checked in twice (Task 1).
5. The network is slow or drops during the demo: it retries or says so clearly, never reports a false pass (Task 2).

## Files

| File | Responsibility |
|---|---|
| `contracts/purse/src/types.rs` | Stored types, inputs, errors, limits |
| `contracts/purse/src/lib.rs` | The nine functions and the read functions |
| `contracts/purse/src/test.rs` | One test per rule, plus the money test |
| `demo/purse.mjs` | Connects to the contract, funds accounts, sends and retries |
| `demo/run.mjs` | The two scenarios and their checks |
| `.env` | Public testnet settings only, including the contract ID |

---

### Task 1: The contract

**Interfaces, produced:**

```rust
pub enum State { Open, Started, Posted, Frozen, RefundPending, PaymentDue, Paid, Refunded, Cancelled }
pub enum Decision { Result, Refund }
pub struct Team { pub name: String, pub captain_name: String, pub captain: Address }
pub struct NewTournament { pub name: String, pub link: String, pub referee: Address, pub amount: i128,
                           pub first_bps: u32, pub result_due: u64, pub objection_secs: u64 }

__constructor(xlm: Address)
create(organiser: Address, details: NewTournament) -> Result<u32, Error>
check_in(id: u32, team: Team) -> Result<u32, Error>                       // returns the team's index
start(id: u32, list_hash: BytesN<32>) -> Result<(), Error>
cancel(id: u32) -> Result<(), Error>
post_result(id: u32, by: Address, first: u32, second: u32, is_ruling: bool) -> Result<(), Error>
sign(id: u32, captain: Address, first: u32, second: u32) -> Result<(), Error>
object(id: u32, by: Address, against: Decision) -> Result<(), Error>
refund(id: u32) -> Result<(), Error>
settle(id: u32) -> Result<(), Error>
get(id) -> Result<Tournament, Error>   teams(id) -> Result<Vec<Team>, Error>
list_hash(id) -> Result<BytesN<32>, Error>   count() -> u32
```

`list_hash` is SHA-256 of the team list's XDR. `post_result` and `sign` take the caller's address so the wrong
person gets `NotReferee` or `NotFinalist`, not a generic failure.

- [x] Write the tests below. Run `cargo test`. Expect failure: functions missing.

| Test | Asserts |
|---|---|
| `create_locks_the_purse` | Contract balance rises, organiser's falls, state `Open` |
| `create_refuses_bad_details` | `BadSplit`, `ShareTooSmall`, `BadResultDue`, `BadObjectionPeriod`, `SameAddress`, `BadName` |
| `check_in_needs_the_referee` | Only the referee's authorisation is recorded |
| `check_in_refuses_duplicates_and_a_33rd_team` | `TeamTwice`, `TeamLimit` |
| `start_needs_the_exact_list` | A stale hash gives `ListChanged`; one team gives `NotEnoughTeams` |
| `list_is_final_after_start` | `check_in` gives `AlreadyStarted` |
| `cancel_works_only_before_start` | Refunds before; `AlreadyStarted` after, balance unchanged |
| `only_the_referee_posts` | Captain and organiser get `NotReferee` |
| `three_signatures_pay_at_once` | 70/30 split paid, contract balance zero, state `Paid` |
| `one_captain_is_not_enough` | State stays `Posted`, nobody paid |
| `losers_cannot_sign` | `NotFinalist` |
| `a_signature_names_the_result` | Signing a different placing gives `ResultChanged` |
| `silence_pays_after_the_period` | `NotYet` one second early; pays at the exact second; objecting then gives `ObjectionClosed` |
| `objection_freezes_then_second_post_is_final` | `settle` gives `NothingToSettle`; re-post pays at once; objecting after gives `Finished` |
| `strangers_cannot_object` | `CannotObject` |
| `refund_waits_a_day_even_with_a_short_period` | `RefundTooEarly` before due; `NotYet` at 60 seconds; pays organiser at 24 hours |
| `one_objection_ends_refunds` | State `Started`; next `refund` gives `RefundsEnded` |
| `result_replaces_a_waiting_refund` | State `Posted`, new period starts |
| `result_after_blocked_refund_can_be_objected_to` | It is not final; `object` works |
| `winner_takes_all` | `first_bps` 10,000 pays first everything |
| `money_always_adds_up` | 300 generated amounts and splits: first + second = purse, second = floor |
| `tournaments_do_not_share_money` | Settling one leaves the other's balance whole |

Added after the contract review:

| Test | Asserts |
|---|---|
| `one_blocked_account_cannot_hold_up_the_other_winner` | The other winner is paid, state `PaymentDue`; a retry gives `PaymentRefused` until the account can be paid |
| `two_blocked_accounts_are_paid_one_at_a_time` | Each is paid once, as soon as it can be |
| `a_repeated_first_post_is_not_a_ruling` | `RulingNeeded` after an objection; `NothingToRule` without one |
| `an_objection_names_what_it_is_against` | `DecisionChanged` if it no longer matches |
| `result_can_replace_a_refund_until_it_is_completed` | Works even after the refund's wait has ended |
| `a_finished_tournament_stays_finished` | Every function gives `Finished`, and other purses are untouched |
| `create_accepts_the_largest_details` | The limits themselves are allowed |
| `a_payout_is_announced` | One `PaidOut` event per winner |
| `every_change_renews_the_records` | A later change renews all three records to the maximum |

- [x] Implement `types.rs` and `lib.rs`. State is saved before money moves.
- [x] Run `cargo test`. Expect every test to pass.
- [x] Run `stellar contract build`. Expect a `.wasm` file.
- [x] Commit.

### Task 2: The demo command

**Consumes:** the functions above. **Produces:** `connect(keypair) -> client`, `fund(keypair)`, `send(label, tx)`
in `demo/purse.mjs`, and `npm run demo`.

- [x] `.env` holds `NEXT_PUBLIC_PURSE_CONTRACT_ID`, `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_NETWORK_PASSPHRASE`.
- [x] `demo/purse.mjs`: read the contract's interface from the network; retry reads and funding up to five
      times; after sending, look the transaction up by hash rather than sending it again.
- [x] `demo/run.mjs`, **fast path:** purse 100 XLM, 70/30, four teams. Check each winner received exactly their
      share and the purse is empty.
- [x] `demo/run.mjs`, **blocked:** after the start, organiser's `cancel` must fail with `AlreadyStarted`, a
      loser's `post_result` with `NotReferee`, and a loser's `sign` with `NotFinalist`. Check the purse is unchanged.
- [x] Any other outcome prints what happened and exits with code 1.

### Task 3: Testnet

**Consumes:** the `.wasm` and the demo.

- [x] Create a testnet-only deployer key, stored by the CLI outside the repo.
- [x] Deploy with testnet's XLM token address, taken from the CLI, not typed in.
- [x] Put the contract ID in `.env`. Run `npm run demo`. Expect both scenarios to pass and exit code 0.
- [x] Pay a captain whose account was never created. If it blocks the payout, fix the contract and redeploy.
- [x] Record the CLI and SDK versions, contract ID and transaction hashes.
- [x] Commit.
