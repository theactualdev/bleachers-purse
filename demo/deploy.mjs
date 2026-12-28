// npm run deploy -- <wasm hash>
//
// Creates a new purse contract from code uploaded with `stellar contract upload`, then prints its ID
// for .env. Needed after any change to the contract, because a deployed one can't be upgraded.
import { deployPurse } from "./purse.mjs";

const wasmHash = process.argv[2];
if (!/^[0-9a-f]{64}$/.test(wasmHash ?? "")) {
  console.error("Usage: npm run deploy -- <wasm hash, as printed by stellar contract upload>");
  process.exit(1);
}
const { id, link } = await deployPurse(wasmHash);
console.log(`NEXT_PUBLIC_PURSE_CONTRACT_ID=${id}\n${link}`);
