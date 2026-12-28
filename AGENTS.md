# Bleachers Purse

Prize money for amateur tournaments, locked in a Stellar contract before teams play.

## How to run

Start the demo (Node 22.12 or newer, no keys or setup needed):

```sh
npm install
npm run demo
```

It exits with code 0 only if both scenarios pass on testnet.

Test the contract (Rust 1.91 or newer):

```sh
cargo test
```

## Where things are

- `contracts/purse/src/lib.rs`: the nine functions that change anything, then the read functions
- `contracts/purse/src/types.rs`: limits, stored types and named errors
- `contracts/purse/src/test.rs`: tests, grouped by rule
- `demo/`: the demo command
- `.env`: public testnet settings, including the contract ID. No secrets
- `docs/superpowers/specs/`: the design and its rules

## Rules for changes

- The deployed contract can't be upgraded. A change to it means a new deployment and a new ID in `.env`.
- Every rule has a named error in `types.rs` with a plain-language description, because the app and the
  demo show it as is.
- Error numbers stay above 100, clear of the XLM token contract's own.
- Save the new state before moving money.
- Any account can refuse a payment, on purpose or not. Never let one refusal hold up someone else's money.
- If a rule changes, update "Not yet enforced" in the README.
