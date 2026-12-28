// npm run spec
//
// Saves the deployed contract's functions and error messages to lib/purse-spec.json, so pages don't
// download the contract to learn them. Run it after deploying a contract with different functions.
import { writeFileSync } from "node:fs";
import { contract } from "@stellar/stellar-sdk";

const client = await contract.Client.from({
  contractId: process.env.NEXT_PUBLIC_PURSE_CONTRACT_ID,
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL,
  networkPassphrase: process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE,
});
const entries = client.spec.entries.map((entry) => entry.toXdr("base64"));
writeFileSync(
  new URL("../lib/purse-spec.json", import.meta.url),
  `${JSON.stringify(entries, null, 2)}\n`,
);
console.log(`Saved ${entries.length} entries.`);
