import type { Call, Receipt } from "../purse";

/** Anyone who can act on a tournament, however they sign. Pages only ever use this. */
export interface Signer {
  kind: "wallet" | "passkey" | "test";
  /** What to call it on screen, such as "Varial". */
  name: string;
  address: string;
  /**
   * Signs a call, sends it and waits until it's on the ledger.
   *
   * Browsers only let a page open a window or ask for a passkey straight after a tap, and preparing
   * a call takes longer than that. A signer that does either waits for `nextTap` first.
   */
  send(call: Call, progress: Progress): Promise<Receipt>;
}

/** How a signer tells the page what it's waiting for. */
export interface Progress {
  nextTap(): Promise<void>;
  /** The person is being asked to sign, on their device or in their wallet. */
  signing(): void;
  /** They have signed, and it's on its way to the ledger. */
  sending(): void;
}
