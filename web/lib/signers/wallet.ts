// Stellar wallets, through Stellar Wallets Kit. The kit is only downloaded once it's needed.
import { NETWORK_PASSPHRASE } from "../config";
import { shortAddress } from "../format";
import { makeCall } from "../purse";
import { PurseError, sendFrom } from "../stellar";
import type { Signer } from "./signer";

/** LOBSTR is left out because its extension can't be told to use testnet. */
export const WALLETS = [
  { id: "varial", name: "Varial", note: "Browser extension, formerly Freighter", opensWindow: false },
  { id: "xbull", name: "xBull", note: "Opens its own page, also on a phone", opensWindow: true },
  { id: "albedo", name: "Albedo", note: "Opens its own page, also on a phone", opensWindow: true },
] as const;

export type Wallet = (typeof WALLETS)[number];
export type WalletId = Wallet["id"];

const findWallet = (id: WalletId): Wallet => WALLETS.find((wallet) => wallet.id === id)!;

async function downloadKit() {
  const [{ StellarWalletsKit, Networks }, { VarialModule }, { xBullModule }, { AlbedoModule }] =
    await Promise.all([
      import("@creit.tech/stellar-wallets-kit"),
      import("@creit.tech/stellar-wallets-kit/modules/varial"),
      import("@creit.tech/stellar-wallets-kit/modules/xbull"),
      import("@creit.tech/stellar-wallets-kit/modules/albedo"),
    ]);
  StellarWalletsKit.init({
    network: Networks.TESTNET,
    modules: [new VarialModule(), new xBullModule(), new AlbedoModule()],
  });
  return StellarWalletsKit;
}

let download: ReturnType<typeof downloadKit> | undefined;

/** Call this before someone picks a wallet, so that its window can open the moment they do. */
export function loadKit() {
  download ??= downloadKit().catch(() => {
    download = undefined;
    throw new PurseError("The wallet list didn’t load. Check your connection and try again.");
  });
  return download;
}

/** Wallets reject with plain objects, and each has its own wording for "no". */
function walletError(error: unknown, name: string): Error {
  if (error instanceof PurseError) return error;
  const message = (error as { message?: string })?.message ?? "";
  if (/reject|declin|denied|cancel|closed/i.test(message)) {
    return new PurseError(`Nothing was sent, because it wasn’t approved in ${name}.`);
  }
  return new PurseError(message ? `${name}: ${message}` : `${name} didn’t answer. Try again.`);
}

/** Asks a wallet for its address. */
export async function connectWallet(id: WalletId): Promise<Signer> {
  const { name } = findWallet(id);
  try {
    const kit = await loadKit();
    kit.setWallet(id);
    if (!(await kit.selectedModule.isAvailable())) {
      throw new PurseError(`${name} isn’t installed in this browser, or it’s locked.`);
    }
    const { address } = await kit.fetchAddress();
    return walletSigner(id, address);
  } catch (error) {
    throw walletError(error, name);
  }
}

/** A wallet that was connected before. It isn't asked for anything until there's something to sign. */
export function walletSigner(id: WalletId, address: string): Signer {
  const { name, opensWindow } = findWallet(id);
  return {
    kind: "wallet",
    name,
    address,
    send(call, progress) {
      const signTransaction = async (transaction: string) => {
        try {
          const kit = await loadKit();
          kit.setWallet(id);
          if (opensWindow) await progress.nextTap();
          progress.signing();
          const signed = await kit.signTransaction(transaction, {
            address,
            networkPassphrase: NETWORK_PASSPHRASE,
          });
          // Varial signs with whichever account is open in it, whatever address it's asked for.
          if (signed.signerAddress && signed.signerAddress !== address) {
            throw new PurseError(
              `Nothing was sent, because ${name} is now on a different account. Switch it back to ${shortAddress(address)}, or sign in again with the new one.`,
            );
          }
          progress.sending();
          return signed;
        } catch (error) {
          throw walletError(error, name);
        }
      };
      return makeCall(sendFrom({ address, signTransaction }), call);
    },
  };
}
