/**
 * Real attempts to steal a song's money, sent to Stellar so the refusal is public.
 *
 * Wallets normally stop a call that will fail before it is sent. Here we send it
 * anyway: we borrow the resource list of an honest claim on the same song, swap
 * in the thief's arguments, and let the network turn it down.
 */
import {
  Account,
  Address,
  Keypair,
  Operation,
  type SorobanDataBuilder,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import {
  PASSPHRASE,
  RPC_URL,
  type SignedPageCheck,
  deployment,
  ensureUsdc,
  explain,
  fundWithTestXlm,
  keypairSigner,
  paySet,
  registry,
  takeBack,
  toUnits,
} from "./chain.ts";
import { newDemoIsrc } from "./demo.ts";

const server = new rpc.Server(RPC_URL);

export const PRIZE = 5;
/** Bicep, Glue. A real artist whose page we really read. */
export const REAL_SONG = "GBCFB1700229";

/** Asks the page checker to sign. The browser and the check script reach it differently. */
export type AskCheck = (isrc: string, payee: string, url?: string) => Promise<SignedPageCheck>;

export type Scene = { dj: Keypair; artist: Keypair; thief: Keypair; song: string; otherSong: string; paidIn: string };
export type Outcome = { hash: string; returned?: string };

/** Makes three throwaway wallets and pays two made-up songs. */
export async function setScene(say: (step: string) => void = () => {}): Promise<Scene> {
  const [dj, artist, thief] = [Keypair.random(), Keypair.random(), Keypair.random()];
  const [song, otherSong] = [newDemoIsrc(), newDemoIsrc()];
  say("Making wallets for a DJ, an artist and you…");
  await Promise.all([
    ensureUsdc(keypairSigner(dj), PRIZE * 2),
    fundWithTestXlm(artist.publicKey()),
    fundWithTestXlm(thief.publicKey()),
  ]);
  say("The DJ is paying the song…");
  const lines = [song, otherSong].map((isrc) => ({ isrc, amount: toUnits(PRIZE) }));
  const { hash: paidIn } = await paySet(keypairSigner(dj), "Songs to steal", lines);
  return { dj, artist, thief, song, otherSong, paidIn };
}

/** 1. Sign your own approval and hope nobody checks. */
export async function forgeApproval({ thief, song }: Scene, ask: AskCheck): Promise<Outcome> {
  const real = await ask(song, thief.publicKey());
  const forged = { ...real, signature: Buffer.from(thief.sign(Buffer.from("this page shows my address"))).toString("hex") };
  return refused(thief, "claim", claimArgs(thief, song, forged), await honestResources(thief, song, real), /Crypto/);
}

/** 2. Send the artist's own approval, with the thief's address as the one to pay. */
export async function copyApproval({ artist, thief, song }: Scene, ask: AskCheck): Promise<Outcome> {
  const artists = await ask(song, artist.publicKey());
  return refused(thief, "claim", claimArgs(thief, song, artists), await honestResources(artist, song, artists), /Crypto/);
}

/** 3. Get a real approval for one song and use it on another. */
export async function swapSong({ artist, thief, song, otherSong }: Scene, ask: AskCheck): Promise<Outcome> {
  const [forOther, honest] = await Promise.all([ask(otherSong, thief.publicKey()), ask(song, artist.publicKey())]);
  return refused(thief, "claim", claimArgs(thief, song, forOther), await honestResources(artist, song, honest), /Crypto/);
}

/** 4. Fool the page check, open a claim, and try to be paid before the wait ends. The DJ then takes the money back. */
export async function skipWait({ dj, thief, otherSong }: Scene, ask: AskCheck): Promise<Outcome> {
  const claim = await buildClaim(thief, otherSong, await ask(otherSong, thief.publicKey()));
  const resources = resourcesOf(claim);
  await claim.signAndSend();
  const outcome = await refused(thief, "finish_claim", [nativeToScVal(otherSong)], resources, /waiting period/);
  const { hash: returned } = await takeBack(keypairSigner(dj), otherSong);
  return { ...outcome, returned };
}

/** The same approval sent by the person it names. This one must work. */
export async function honestClaim({ artist, song }: Scene, ask: AskCheck): Promise<Outcome> {
  const claim = await buildClaim(artist, song, await ask(song, artist.publicKey()));
  const sent = await claim.signAndSend();
  sent.result.unwrap();
  return { hash: sent.sendTransactionResponse?.hash ?? "" };
}

function buildClaim(who: Keypair, isrc: string, check: SignedPageCheck) {
  return registry(keypairSigner(who)).claim({
    payee: who.publicKey(),
    isrc,
    proof: check.proof,
    expires: BigInt(check.expires),
    signature: Buffer.from(check.signature, "hex"),
  });
}

function resourcesOf({ simulation }: Awaited<ReturnType<typeof buildClaim>>) {
  if (!simulation || !rpc.Api.isSimulationSuccess(simulation)) throw new Error("Stellar's test network did not answer. Try again.");
  return { data: simulation.transactionData, fee: Number(simulation.minResourceFee) };
}

const honestResources = async (who: Keypair, isrc: string, check: SignedPageCheck) =>
  resourcesOf(await buildClaim(who, isrc, check));

/** Same order as `claim` in contracts/registry/src/lib.rs. */
function claimArgs(payee: Keypair, isrc: string, check: SignedPageCheck): xdr.ScVal[] {
  return [
    new Address(payee.publicKey()).toScVal(),
    nativeToScVal(isrc),
    nativeToScVal(check.proof),
    nativeToScVal(BigInt(check.expires), { type: "u64" }),
    xdr.ScVal.scvBytes(Buffer.from(check.signature, "hex")),
  ];
}

/** Sends the call and returns its hash. Throws if it worked, or failed for a reason other than `why`. */
async function refused(
  thief: Keypair,
  method: string,
  args: xdr.ScVal[],
  resources: { data: SorobanDataBuilder; fee: number },
  why: RegExp,
): Promise<Outcome> {
  const contract = deployment.registry;
  const auth = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({ contractAddress: new Address(contract).toScAddress(), functionName: method, args }),
      ),
      subInvocations: [],
    }),
  });
  const account = await server.getAccount(thief.publicKey());
  const tx = new TransactionBuilder(new Account(account.accountId(), account.sequenceNumber()), {
    fee: String(resources.fee + 1000),
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(Operation.invokeContractFunction({ contract, function: method, args, auth: [auth] }))
    .setSorobanData(resources.data.build())
    .setTimeout(60)
    .build();

  // Ask why it would fail first: the network's public answer only says that it did.
  const trial = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationSuccess(trial)) throw new Error("The contract would accept this. That should never happen.");
  const reason = "error" in trial ? trial.error : "";
  if (!why.test(reason) && !why.test(explain(reason))) throw new Error(`Refused, but for another reason: ${explain(reason)}`);

  tx.sign(thief);
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") throw new Error("Stellar's test network is busy. Try again.");
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status === "SUCCESS") throw new Error("The contract accepted this. That should never happen.");
  if (done.status !== "FAILED") throw new Error("Stellar's test network did not answer in time. Try again.");
  return { hash: sent.hash };
}
