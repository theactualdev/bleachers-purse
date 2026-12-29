/**
 * The contract goes by the latest ledger's time. Those close about every five seconds and take a
 * moment to arrive, so it was three to ten seconds behind whenever it was measured.
 */
const BEHIND_SECS = 10;

/** The time the contract goes by, in seconds, so that a button never appears before it would work. */
export const ledgerNow = () => Math.floor(Date.now() / 1000) - BEHIND_SECS;
