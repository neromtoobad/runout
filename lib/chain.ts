/** Everything that talks to Stellar. Runs in the browser and in Node scripts. */
import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import deployment from "../deployments/testnet.json" with { type: "json" };
import { Client, Errors } from "./registry-client.ts";

export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const PASSPHRASE = Networks.TESTNET;
export const USDC = new Asset("USDC", deployment.usdcIssuer);
export const MAX_SONGS = 40;
export { deployment };

const horizon = new Horizon.Server(HORIZON_URL);

/** Anything that can sign: a wallet extension, a test wallet or a script key. */
export type Signer = { address: string; sign: (xdr: string) => Promise<string> };

export function keypairSigner(keypair: Keypair): Signer {
  return {
    address: keypair.publicKey(),
    sign: async (xdr) => {
      const tx = TransactionBuilder.fromXDR(xdr, PASSPHRASE);
      tx.sign(keypair);
      return tx.toXDR();
    },
  };
}

/** Registry client. Without a signer it can only read. */
export function registry(signer?: Signer): Client {
  return new Client({
    contractId: deployment.registry,
    networkPassphrase: PASSPHRASE,
    rpcUrl: RPC_URL,
    publicKey: signer?.address,
    signTransaction: signer
      ? async (xdr) => ({ signedTxXdr: await signer.sign(xdr), signerAddress: signer.address })
      : undefined,
  });
}

/** The same address the contract's `song_address` returns, worked out without asking the network. */
export function songAddress(isrc: string): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(Buffer.from(PASSPHRASE)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: new Address(deployment.registry).toScAddress(),
          salt: hash(Buffer.from(`isrc:${isrc}`)),
        }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(Buffer.from(preimage.toXDR())));
}

export type SongPayment = { isrc: string; amount: bigint };

export async function paySet(signer: Signer, title: string, lines: SongPayment[]) {
  return submit(() => registry(signer).pay_set({ payer: signer.address, title, lines }));
}

export type SignedPageCheck = { proof: string; expires: number; signature: string };

export async function claimSong(signer: Signer, isrc: string, check: SignedPageCheck) {
  return submit(() =>
    registry(signer).claim({
      payee: signer.address,
      isrc,
      proof: check.proof,
      expires: BigInt(check.expires),
      signature: Buffer.from(check.signature, "hex"),
    }),
  );
}

export async function finishClaim(signer: Signer, isrc: string) {
  return submit(() => registry(signer).finish_claim({ isrc }));
}

export async function withdraw(signer: Signer, isrc: string) {
  return submit(() => registry(signer).withdraw({ isrc, token: deployment.token, to: signer.address }));
}

export async function takeBack(signer: Signer, isrc: string) {
  return submit(() => registry(signer).take_back({ payer: signer.address, isrc }));
}

type ResultLike<T> = { isOk(): boolean; unwrap(): T };
type Submittable<T> = {
  result: ResultLike<T>;
  simulation?: object;
  signAndSend: () => Promise<{
    result: ResultLike<T>;
    sendTransactionResponse?: { hash: string };
    getTransactionResponse?: { status: string };
  }>;
};

const TRIES = 5;

/**
 * Signs, sends and waits. Contract errors are raised before anything is signed.
 *
 * Every paid set takes the next number from one counter, so when two people pay
 * in the same few seconds the network turns one of them down. Nothing has moved
 * then, so we build the call again and resend it. We only do that after a clear
 * "failed": if the answer never came, sending again could pay twice.
 */
export async function submit<T>(build: () => Promise<Submittable<T>>, pauseMs = 1500): Promise<{ value: T; hash: string }> {
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const tx = await build();
    if (!tx.result.isOk()) {
      const failure = tx.simulation && "error" in tx.simulation ? String(tx.simulation.error) : "";
      throw new Error(explain(failure));
    }
    const sent = await tx.signAndSend();
    if (sent.getTransactionResponse?.status !== "FAILED") {
      return { value: sent.result.unwrap(), hash: sent.sendTransactionResponse?.hash ?? "" };
    }
    await new Promise((resolve) => setTimeout(resolve, Math.random() * pauseMs * attempt));
  }
  throw new Error("Stellar is busy and turned this down. No money moved. Try again.");
}

const MESSAGES: Record<string, string> = {
  BadIsrc: "That is not a valid song code.",
  BadLineCount: `A set can have 1 to ${MAX_SONGS} songs.`,
  BadAmount: "Every song needs an amount above zero.",
  TextTooLong: "That text is too long.",
  ProofExpired: "The page check is too old. Check the page again.",
  AlreadyOwned: "This song already belongs to its artist.",
  NoClaim: "Nobody has claimed this song yet.",
  StillWaiting: "The waiting period is not over yet.",
  NotOwned: "Nobody owns this song yet.",
  NothingThere: "There is nothing to pay out.",
  TooEarly: "You can take money back while a claim is waiting, or after the refund date.",
  OldProof: "A newer page check was already used for this song. Check the page again.",
  Disputed: "Someone else has claimed this song. Check your page again to stop their claim.",
};

/** The USDC token's own error numbers. The registry's start at 101. */
const TOKEN_MESSAGES: Record<number, string> = {
  10: "There is not enough USDC in this wallet.",
  13: "The wallet being paid is not set up to hold USDC yet.",
};

/** Turns the network's "Error(Contract, #107)" into a sentence. */
export function explain(failure: string): string {
  const code = Number(failure.match(/Error\(Contract, #(\d+)\)/)?.[1]);
  return MESSAGES[Errors[code as keyof typeof Errors]?.message] ?? TOKEN_MESSAGES[code] ?? "Stellar refused this. Nothing was sent.";
}

// ---- accounts ----

export type Balances = { exists: boolean; xlm: number; usdc: number | null };

/** `usdc` is null when the account has not been set up to hold USDC. */
export async function balances(address: string): Promise<Balances> {
  try {
    const account = await horizon.loadAccount(address);
    const usdc = account.balances.find(
      (b) => "asset_code" in b && b.asset_code === "USDC" && b.asset_issuer === deployment.usdcIssuer,
    );
    const xlm = account.balances.find((b) => b.asset_type === "native");
    return { exists: true, xlm: Number(xlm?.balance ?? 0), usdc: usdc ? Number(usdc.balance) : null };
  } catch (error) {
    if ((error as { response?: { status?: number } }).response?.status === 404) {
      return { exists: false, xlm: 0, usdc: null };
    }
    throw error;
  }
}

export async function fundWithTestXlm(address: string): Promise<void> {
  const response = await fetch(`https://friendbot.stellar.org?addr=${address}`);
  if (!response.ok) throw new Error("Stellar's test faucet did not answer. Try again in a minute.");
}

/** Let the account hold USDC and, if asked, buy some on Stellar's exchange with test XLM. */
export async function setUpUsdc(signer: Signer, buyWithXlm = 0): Promise<string> {
  const source = await horizon.loadAccount(signer.address);
  const builder = new TransactionBuilder(new Account(signer.address, source.sequence), {
    fee: String(Number(BASE_FEE) * 100),
    networkPassphrase: PASSPHRASE,
  }).addOperation(Operation.changeTrust({ asset: USDC }));
  if (buyWithXlm > 0) {
    const sendAmount = buyWithXlm.toFixed(7);
    const paths = await horizon.strictSendPaths(Asset.native(), sendAmount, [USDC]).call();
    const best = paths.records[0];
    if (!best) throw new Error("No test USDC is for sale on Stellar's test exchange right now.");
    builder.addOperation(
      Operation.pathPaymentStrictSend({
        sendAsset: Asset.native(),
        sendAmount,
        destination: signer.address,
        destAsset: USDC,
        destMin: (Number(best.destination_amount) * 0.97).toFixed(7),
        path: best.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code, p.asset_issuer))),
      }),
    );
  }
  const signed = await signer.sign(builder.setTimeout(60).build().toXDR());
  const sent = await horizon.submitTransaction(TransactionBuilder.fromXDR(signed, PASSPHRASE) as Transaction);
  return sent.hash;
}

/** Gets the account ready to spend `amount` USDC, using free test money where it can. */
export async function ensureUsdc(signer: Signer, amount: number): Promise<void> {
  let now = await balances(signer.address);
  if (!now.exists) {
    await fundWithTestXlm(signer.address);
    now = await balances(signer.address);
  }
  if (now.usdc !== null && now.usdc >= amount) return;
  const buyWithXlm = amount > 0 ? Math.min(Math.max(amount, 100), now.xlm - 50) : 0;
  if (buyWithXlm < 0) throw new Error("This wallet needs more test XLM for fees.");
  await setUpUsdc(signer, buyWithXlm);
  const after = await balances(signer.address);
  if ((after.usdc ?? 0) < amount) {
    throw new Error(`This wallet has ${after.usdc?.toFixed(2)} USDC. Lower the amount or add test USDC.`);
  }
}

/** USDC held at any address, including a song that has no contract yet. */
export async function usdcAt(address: string): Promise<bigint> {
  const server = new rpc.Server(RPC_URL);
  const { balanceEntry } = await server.getAssetBalance(address, USDC, PASSPHRASE);
  return BigInt(balanceEntry?.amount ?? 0);
}

/** The most ledger entries Stellar returns for one request. */
const MAX_KEYS = 200;

/** Reads many entries of one contract. The answer has a null wherever nothing is stored. */
async function readEntries<T>(contract: string, keys: xdr.ScVal[]): Promise<(T | null)[]> {
  const server = new rpc.Server(RPC_URL);
  const ledgerKeys = keys.map((key) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contract).toScAddress(),
        key,
        durability: xdr.ContractDataDurability.persistent,
      }),
    ),
  );
  const groups = Array.from({ length: Math.ceil(ledgerKeys.length / MAX_KEYS) }, (_, i) =>
    ledgerKeys.slice(i * MAX_KEYS, (i + 1) * MAX_KEYS),
  );
  const answers = await Promise.all(groups.map((group) => server.getLedgerEntries(...group)));
  const found = new Map(answers.flatMap(({ entries }) => entries).map((entry) => [entry.key.toXDR("base64"), entry.val]));
  return ledgerKeys.map((key) => {
    const value = found.get(key.toXDR("base64"));
    return value?.type === "contractData" ? (scValToNative(value.contractData.val) as T) : null;
  });
}

export type PaidSong = { isrc: string; waiting: bigint; owner: string | null };

/** Which of these songs were ever paid, and what each holds now. Two reads, however many songs. */
export async function findPaidSongs(isrcs: string[]): Promise<PaidSong[]> {
  const entry = (name: string, value: xdr.ScVal) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name), value]);
  const songs = await readEntries<{ owner?: string; sets: number[] }>(
    deployment.registry,
    isrcs.map((isrc) => entry("Song", nativeToScVal(isrc))),
  );
  const paid = isrcs.flatMap((isrc, i) => (songs[i]?.sets.length ? [{ isrc, owner: songs[i].owner ?? null }] : []));
  const held = await readEntries<{ amount: bigint }>(
    deployment.token,
    paid.map(({ isrc }) => entry("Balance", new Address(songAddress(isrc)).toScVal())),
  );
  return paid.map((song, i) => ({ ...song, waiting: held[i]?.amount ?? 0n }));
}

// ---- amounts and links ----

const UNIT = 10_000_000n;

/** 12.5 → 125000000n. USDC has 7 decimals on Stellar. */
export function toUnits(amount: number): bigint {
  return BigInt(Math.round(amount * Number(UNIT)));
}

/** Shares that add up to exactly `total`. The first songs get any leftover unit. */
export function splitEvenly(total: bigint, parts: number): bigint[] {
  const count = BigInt(parts);
  return Array.from({ length: parts }, (_, i) => total / count + (BigInt(i) < total % count ? 1n : 0n));
}

export function fromUnits(units: bigint): number {
  return Number(units) / Number(UNIT);
}

export const explorer = {
  tx: (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`,
  contract: (address: string) => `https://stellar.expert/explorer/testnet/contract/${address}`,
  account: (address: string) => `https://stellar.expert/explorer/testnet/account/${address}`,
};
