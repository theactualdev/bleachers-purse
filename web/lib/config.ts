export const CONTRACT_ID = process.env.NEXT_PUBLIC_PURSE_CONTRACT_ID ?? "";
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "";
export const NETWORK_PASSPHRASE = process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE ?? "";

export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const BLEACHERS_HOST = "bleacherss.vercel.app";

const EXPLORER = "https://stellar.expert/explorer/testnet";
export const contractUrl = `${EXPLORER}/contract/${CONTRACT_ID}`;
export const transactionUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const accountUrl = (address: string) =>
  `${EXPLORER}/${address.startsWith("C") ? "contract" : "account"}/${address}`;

/** Tournaments already on the contract, for people who arrive without a link. */
export const EXAMPLES = {
  locked: Number(process.env.NEXT_PUBLIC_EXAMPLE_LOCKED),
  paid: Number(process.env.NEXT_PUBLIC_EXAMPLE_PAID),
  /** The transaction that paid both winners of the paid one. */
  payment: process.env.NEXT_PUBLIC_EXAMPLE_PAYMENT ?? "",
  /** An organiser asking for a prize back after the start, and being refused. */
  refusedCancel: process.env.NEXT_PUBLIC_EXAMPLE_REFUSED_CANCEL ?? "",
};

export const isExample = (id: number) => id === EXAMPLES.locked || id === EXAMPLES.paid;
