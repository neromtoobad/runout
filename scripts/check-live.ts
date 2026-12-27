/**
 * Checks what the README says against the live contract and site.
 *
 *   npm run check:live            about two minutes
 *   npm run check:live -- --full  also waits for a claim to pay out, about 5 minutes
 *
 * It makes a throwaway wallet and uses free test money. SITE picks another server.
 */
import { Address, Keypair, rpc, xdr } from "@stellar/stellar-sdk";
import {
  RPC_URL,
  type SignedPageCheck,
  balances,
  claimSong,
  deployment,
  ensureUsdc,
  explorer,
  finishClaim,
  fromUnits,
  keypairSigner,
  paySet,
  registry,
  takeBack,
  toUnits,
  usdcAt,
  withdraw,
} from "../lib/chain.ts";
import { newDemoIsrc } from "../lib/demo.ts";
import { type Outcome, PRIZE, type Scene, copyApproval, forgeApproval, setScene, skipWait, swapSong } from "../lib/steal.ts";

const SITE = (process.env.SITE || "https://runout.nerom.site").replace(/\/$/, "");
const FULL = process.argv.includes("--full");
const server = new rpc.Server(RPC_URL);
let failures = 0;

async function check(name: string, test: () => Promise<string | void>) {
  try {
    console.log(`PASS  ${name}`, (await test()) ?? "");
  } catch (error) {
    failures++;
    console.log(`FAIL  ${name}\n      ${error instanceof Error ? error.message : error}`);
  }
}

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

/** Passes only if the call fails with this message. */
async function refuses(work: Promise<unknown>, message: RegExp) {
  const refusal = await work.then(() => null, (error: Error) => error.message);
  expect(refusal !== null, "it was accepted");
  expect(message.test(refusal!), `expected ${message}, got: ${refusal}`);
}

async function contractExists(address: string): Promise<boolean> {
  const key = xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(address).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
  return (await server.getLedgerEntries(key)).entries.length > 0;
}

const addressOf = async (isrc: string) => (await registry().song_address({ isrc })).result.unwrap();

async function askForPageCheck(isrc: string, payee: string, url?: string): Promise<SignedPageCheck> {
  const response = await fetch(`${SITE}/api/check-page`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ isrc, payee, url }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

/** The thefts from the /steal page, with wallets of their own so they can run beside everything else. */
async function checkThefts() {
  let scene: Scene | undefined;
  const theft = (name: string, attempt: (scene: Scene, ask: typeof askForPageCheck) => Promise<Outcome>) =>
    check(`Stellar refuses a thief who ${name}`, async () => {
      scene ??= await setScene();
      return explorer.tx((await attempt(scene, askForPageCheck)).hash);
    });
  await theft("makes up an approval", forgeApproval);
  await theft("copies the artist's approval", copyApproval);
  await theft("uses an approval from another song", swapSong);
  await theft("tries to collect before the wait is over", skipWait);
  await check("After every theft the money is still at the song's address", async () => {
    expect(scene !== undefined && fromUnits(await usdcAt(await addressOf(scene.song))) === PRIZE, "wrong balance");
  });
}

const dj = keypairSigner(Keypair.random());
const artist = keypairSigner(Keypair.random());
const stranger = keypairSigner(Keypair.random());
const songs = [newDemoIsrc(), newDemoIsrc(), newDemoIsrc()];
const AMOUNT = 1;

console.log(`Contract ${deployment.registry}\nSite     ${SITE}\n`);
const thefts = checkThefts();
await Promise.all([ensureUsdc(dj, 10), ensureUsdc(artist, 0), ensureUsdc(stranger, 0)]);

await check("Songs have an address before any contract is there", async () => {
  expect(!(await contractExists(await addressOf(songs[0]))), "a contract already exists");
});

await check("One signature pays every song in a set", async () => {
  const { hash } = await paySet(dj, "Live check", songs.map((isrc) => ({ isrc, amount: toUnits(AMOUNT) })));
  return explorer.tx(hash);
});

await check("The money waits at the song's address, still with no contract there", async () => {
  const address = await addressOf(songs[0]);
  expect(fromUnits(await usdcAt(address)) === AMOUNT, "wrong balance");
  expect(!(await contractExists(address)), "a contract was created");
});

// These send nothing, so they can run together.
await Promise.all([
  check("A payment cannot be taken back while nobody has claimed and the refund date is far off", () =>
    refuses(takeBack(dj, songs[0]), /take money back while/)),
  check("A real artist's page without your address is refused", async () => {
    const isrc = "GBCFB1700229"; // Bicep, Glue
    const { pages } = await (await fetch(`${SITE}/api/pages/${isrc}`)).json();
    expect(pages?.length > 0, "no pages were found for this artist");
    await refuses(askForPageCheck(isrc, artist.address, pages[0].url), /not there yet/);
    return pages[0].url;
  }),
  check("An artist's page adds up what is waiting for all their songs", async () => {
    const page = await (await fetch(`${SITE}/artist/369056`)).text(); // Bicep
    expect(page.includes("/song/GBCFB1700229"), "Glue is not listed as paid");
    return `${SITE}/artist/369056`;
  }),
  check("A song has a share card", async () => {
    const card = await fetch(`${SITE}/song/GBCFB1700229/opengraph-image`);
    expect(card.ok && card.headers.get("content-type") === "image/png", "no image came back");
    return card.url;
  }),
  check("A page that is not listed for the artist is refused", () =>
    refuses(askForPageCheck("GBCFB1700229", artist.address, "https://example.com/"), /not listed/)),
  check("A claim with a changed signature is refused", async () => {
    const proof = await askForPageCheck(songs[0], artist.address);
    const signature = (proof.signature[0] === "0" ? "1" : "0") + proof.signature.slice(1);
    await refuses(claimSong(artist, songs[0], { ...proof, signature }), /refused|invalid/i);
  }),
  check("Someone else cannot use an artist's page check", async () => {
    const proof = await askForPageCheck(songs[0], artist.address);
    await refuses(claimSong(dj, songs[0], proof), /refused|invalid/i);
  }),
]);

await check("The artist opens a claim", async () => {
  for (const isrc of songs.slice(0, 2)) await claimSong(artist, isrc, await askForPageCheck(isrc, artist.address));
});

await check("A claim cannot pay out during the waiting period", () =>
  refuses(finishClaim(artist, songs[0]), /waiting period/));

await check("The DJ can take their payment back during the waiting period", async () => {
  const { value, hash } = await takeBack(dj, songs[1]);
  expect(fromUnits(value) === AMOUNT, "wrong amount returned");
  return explorer.tx(hash);
});

await check("A newer page check replaces a wrong claim, and the old check cannot be used again", async () => {
  const old = await askForPageCheck(songs[2], stranger.address);
  await claimSong(stranger, songs[2], old);
  await claimSong(artist, songs[2], await askForPageCheck(songs[2], artist.address));
  await refuses(claimSong(stranger, songs[2], old), /newer page check/);
  const claim = (await registry().open_claim({ isrc: songs[2] })).result;
  expect(claim?.payee === artist.address, "the wrong person holds the claim");
});

await thefts;

if (FULL) {
  console.log(`      waiting ${deployment.waitSecs} seconds for the claim…`);
  await new Promise((resolve) => setTimeout(resolve, (deployment.waitSecs + 10) * 1000));

  await check("Anyone can finish the claim, and the money goes to the artist", async () => {
    const { hash } = await finishClaim(dj, songs[0]);
    expect((await balances(artist.address)).usdc === AMOUNT, "the artist did not get the money");
    return explorer.tx(hash);
  });

  await check("Later payments are the artist's to collect", async () => {
    await paySet(dj, "Live check 2", [{ isrc: songs[0], amount: toUnits(AMOUNT) }]);
    await refuses(takeBack(dj, songs[0]), /already belongs|nothing/i);
    const { hash } = await withdraw(artist, songs[0]);
    expect((await balances(artist.address)).usdc === AMOUNT * 2, "the artist did not get the money");
    return explorer.tx(hash);
  });

  await check("A wrong claim on a paid-out song pauses collecting until the artist's page is checked again", async () => {
    await paySet(dj, "Live check 3", [{ isrc: songs[0], amount: toUnits(AMOUNT) }]);
    await claimSong(stranger, songs[0], await askForPageCheck(songs[0], stranger.address));
    await refuses(withdraw(artist, songs[0]), /Someone else has claimed/);
    const { hash } = await claimSong(artist, songs[0], await askForPageCheck(songs[0], artist.address));
    await withdraw(artist, songs[0]);
    return explorer.tx(hash);
  });
}

console.log(failures ? `\n${failures} failed` : "\nEverything passed");
process.exitCode = failures ? 1 : 0;
