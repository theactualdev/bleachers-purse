// Talks to the purse contract on Stellar testnet. Everything here uses throwaway accounts.
import {
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  contract,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";

const { NEXT_PUBLIC_PURSE_CONTRACT_ID, NEXT_PUBLIC_RPC_URL, NEXT_PUBLIC_NETWORK_PASSPHRASE } =
  process.env;

export const CONTRACT_ID = NEXT_PUBLIC_PURSE_CONTRACT_ID;
const XLM = 10_000_000n;
const EXPLORER = "https://stellar.expert/explorer/testnet";
const FRIENDBOT = "https://friendbot.stellar.org";
const SENDING_LIMIT_MS = 90_000;
const PATIENCE_MS = 120_000;

const server = new rpc.Server(NEXT_PUBLIC_RPC_URL, { timeout: 30_000 });
const network = {
  contractId: CONTRACT_ID,
  rpcUrl: NEXT_PUBLIC_RPC_URL,
  networkPassphrase: NEXT_PUBLIC_NETWORK_PASSPHRASE,
  server,
};

export const toStroops = (xlm) => BigInt(xlm) * XLM;
export const toXlm = (stroops) => Number(stroops) / Number(XLM);
export const contractLink = () => `${EXPLORER}/contract/${CONTRACT_ID}`;
const transactionLink = (hash) => `${EXPLORER}/tx/${hash}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Testnet and home connections both drop requests, so this waits out a short outage. */
async function retry(what, action) {
  const deadline = Date.now() + PATIENCE_MS;
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      // The Stellar library says "Account not found" for any failure, even with no connection.
      const reason = error.message.startsWith("Account not found")
        ? "testnet didn't return the account"
        : error.message;
      if (Date.now() >= deadline) {
        throw new Error(`Couldn't ${what} after ${PATIENCE_MS / 60_000} minutes of trying: ${reason}`, {
          cause: error,
        });
      }
      if (attempt === 3) console.log(`  ..  Slow connection, still trying to ${what} (${reason})`);
      await sleep(Math.min(attempt * 1_500, 8_000));
    }
  }
}

/** A new account with free test XLM. */
export async function newPerson(role) {
  const keys = Keypair.random();
  const address = keys.publicKey();
  await retry(`fund the ${role}`, async () => {
    const response = await fetch(`${FRIENDBOT}?addr=${address}`, {
      signal: AbortSignal.timeout(30_000),
    });
    // A 400 can mean an earlier try worked but its answer was lost, so the account decides.
    if (!response.ok && response.status !== 400) throw new Error(`HTTP ${response.status}`);
    await server.getAccount(address);
  });
  return { role, address, ...contract.basicNodeSigner(keys, NEXT_PUBLIC_NETWORK_PASSPHRASE) };
}

/**
 * Creates a new purse contract from code already uploaded to testnet, and returns its ID. Any
 * account can do this, because whoever deploys the contract has no special power over it.
 */
export async function deployPurse(wasmHash) {
  const deployer = await newPerson("deployer");
  const answer = await rebuildUntil(
    ({ status }) => status === "SUCCESS",
    async () => {
      const call = await retry("prepare the contract", () =>
        contract.Client.deploy(
          { xlm: Asset.native().contractId(NEXT_PUBLIC_NETWORK_PASSPHRASE) },
          {
            ...network,
            wasmHash,
            publicKey: deployer.address,
            signTransaction: deployer.signTransaction,
          },
        ),
      );
      await call.sign();
      return submit(call.signed, "deploy");
    },
  );
  if (answer.status !== "SUCCESS") throw new Error(`deploy: ${answer.problem ?? answer.link}`);
  return { id: Address.fromScVal(answer.returnValue).toString(), link: answer.link };
}

/** Reads the contract's functions and errors from the network, not from a local copy. */
export async function openPurse() {
  if (!CONTRACT_ID) throw new Error("NEXT_PUBLIC_PURSE_CONTRACT_ID is missing from .env");
  const [reader, xlm] = await retry("read the contract", () =>
    Promise.all([
      contract.Client.from(network),
      contract.Client.from({
        ...network,
        contractId: Asset.native().contractId(NEXT_PUBLIC_NETWORK_PASSPHRASE),
      }),
    ]),
  );
  const errors = new Map(
    reader.spec
      .errorCases()
      .map((c) => [c.value, { name: c.name.toString(), message: c.doc.toString() }]),
  );
  const nativeResult = (method, value) => {
    const result = reader.spec.funcResToNative(method, value);
    return typeof result?.unwrap === "function" ? result.unwrap() : result;
  };

  /** Prepares a call by trying it out on the network first. Nothing is sent yet. */
  async function prepare(person, method, args) {
    const client = new contract.Client(reader.spec, {
      ...network,
      publicKey: person?.address,
      signTransaction: person?.signTransaction,
    });
    const call = await retry(`prepare ${method}`, () => client[method](args));
    if (rpc.Api.isSimulationError(call.simulation)) {
      const code = /Error\(Contract, #(\d+)\)/.exec(call.simulation.error)?.[1];
      const reason = errors.get(Number(code));
      throw new Error(
        `${method} was refused: ${reason ? `${reason.name}. ${reason.message}` : call.simulation.error}`,
      );
    }
    return call;
  }

  return {
    address: CONTRACT_ID,

    /** Someone's XLM, in stroops. */
    async balance(address) {
      return (await retry("read a balance", () => xlm.balance({ id: address }))).result;
    },

    async read(method, args) {
      const call = await prepare(undefined, method, args);
      return nativeResult(method, call.simulationData.result.retval);
    },

    /** Signs and sends one call, then waits until it is on the ledger. */
    async send(person, method, args) {
      let fee = 0n;
      const answer = await rebuildUntil(
        ({ status }) => status === "SUCCESS",
        async () => {
          const call = await prepare(person, method, args);
          await call.sign();
          const answer = await submit(call.signed, method);
          fee += BigInt(answer.resultXdr?.feeCharged ?? 0);
          return answer;
        },
      );
      if (answer.status !== "SUCCESS") {
        throw new Error(`${method} failed: ${answer.problem ?? answer.link}`);
      }
      return {
        link: answer.link,
        fee,
        // From the ledger, not the trial run: someone else may have created a tournament meanwhile.
        value: nativeResult(method, answer.returnValue),
      };
    },

    /** What the network says a call needs to read, write and spend, if made right now. */
    async allowance(person, method, args) {
      return (await prepare(person, method, args)).simulationData.transactionData;
    },

    /**
     * Sends a call that should be refused, so the refusal is on the public ledger and not just
     * this program's word. Wallets won't send a call that is going to fail, and the network only
     * gives an allowance to calls that would work, so this borrows one from a permitted call.
     * Returns the contract's reason as the ledger recorded it, or none if it wasn't refused.
     */
    async attempt(person, method, args, allowance) {
      const values = reader.spec.funcArgsToScVals(method, args);
      const permission = new xdr.SorobanAuthorizationEntry({
        credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
        rootInvocation: new xdr.SorobanAuthorizedInvocation({
          function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
            new xdr.InvokeContractArgs({
              contractAddress: new Address(CONTRACT_ID).toScAddress(),
              functionName: method,
              args: values,
            }),
          ),
          subInvocations: [],
        }),
      });
      const answer = await rebuildUntil(
        ({ status }) => status !== "ERROR",
        async () => {
          const account = await retry("read an account", () => server.getAccount(person.address));
          const transaction = new TransactionBuilder(account, {
            fee: BASE_FEE,
            networkPassphrase: NEXT_PUBLIC_NETWORK_PASSPHRASE,
          })
            .addOperation(
              Operation.invokeContractFunction({
                contract: CONTRACT_ID,
                function: method,
                args: values,
                auth: [permission],
              }),
            )
            .setSorobanData(allowance)
            .setTimeout(120)
            .build();
          const { signedTxXdr } = await person.signTransaction(transaction.toXdr());
          return submit(
            TransactionBuilder.fromXdr(signedTxXdr, NEXT_PUBLIC_NETWORK_PASSPHRASE),
            method,
          );
        },
      );
      if (answer.status === "ERROR") throw new Error(`${method}: ${answer.problem}`);
      const code = contractErrorIn(answer);
      return { link: answer.link, status: answer.status, reason: { code, ...errors.get(code) } };
    },
  };
}

/** The error number our contract gave, from the ledger's own record of the transaction. */
function contractErrorIn(answer) {
  return rpc
    .inspectDiagnosticEvents(answer)
    .filter((event) => event.contractId === CONTRACT_ID)
    .flatMap((event) => [...event.topics, event.data].flat())
    .find((value) => value?.type === "contract")?.code;
}

/**
 * Another person's transaction can land between preparing a call and sending it, which makes the
 * prepared one out of date. Starting again is safe, because a failed transaction changes nothing.
 */
async function rebuildUntil(finished, buildAndSend, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    const answer = await buildAndSend();
    if (finished(answer) || attempt === attempts) return answer;
    await sleep(attempt * 2_000);
  }
}

/**
 * Sends a signed transaction and waits for the ledger's answer. Repeating it is safe: a signed
 * transaction has one hash, and the ledger accepts it once at most.
 */
async function submit(signed, method) {
  const deadline = Date.now() + SENDING_LIMIT_MS;
  const sent = await retry(`send ${method}`, async () => {
    const answer = await server.sendTransaction(signed);
    if (answer.status === "TRY_AGAIN_LATER") throw new Error("the network is busy");
    return answer;
  });
  if (sent.status === "ERROR") {
    return { status: "ERROR", problem: `the network didn't accept it (${sent.errorResult?.result.type})` };
  }
  const link = transactionLink(sent.hash);
  while (Date.now() < deadline) {
    const answer = await retry(`look up ${method}`, () => server.getTransaction(sent.hash));
    if (answer.status !== "NOT_FOUND") return { ...answer, link };
    await sleep(1_000);
  }
  throw new Error(`${method} didn't reach the ledger in time: ${link}`);
}
