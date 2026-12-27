"use client";

import Link from "next/link";
import { type ReactNode, useState } from "react";
import { api, messageOf } from "@/lib/api-client.ts";
import type { ArtistPage } from "@/lib/artist-pages.ts";
import { type SignedPageCheck, explorer, fromUnits, songAddress, usdcAt } from "@/lib/chain.ts";
import { money } from "@/lib/format.ts";
import {
  type AskCheck,
  type Outcome,
  PRIZE,
  REAL_SONG,
  type Scene,
  copyApproval,
  forgeApproval,
  honestClaim,
  setScene,
  skipWait,
  swapSong,
} from "@/lib/steal.ts";
import { Record } from "./record.tsx";

const ask: AskCheck = (isrc, payee, url) => api<SignedPageCheck>("/api/check-page", { isrc, payee, url });

type Attempt = {
  id: string;
  title: string;
  plan: string;
  /** Why it failed, shown afterwards. */
  because: string;
  run: (scene: Scene) => Promise<Outcome | { page: string }>;
};

const ATTEMPTS: Attempt[] = [
  {
    id: "forge",
    title: "Make up an approval",
    plan: "A claim needs a signed approval saying the artist's page shows your address. Sign one yourself.",
    because: "The contract checks who signed it, and it wasn't our page checker.",
    run: (scene) => forgeApproval(scene, ask),
  },
  {
    id: "copy",
    title: "Copy the artist's approval",
    plan: "The artist's real approval becomes public when they use it. Send the same one, but ask to be paid yourself.",
    because: "The approval names the artist's address, so it is worth nothing with yours.",
    run: (scene) => copyApproval(scene, ask),
  },
  {
    id: "swap",
    title: "Use an approval from another song",
    plan: "You hold a real approval for a different song. Use it on this one.",
    because: "Each approval names one song. It can't be moved to another.",
    run: (scene) => swapSong(scene, ask),
  },
  {
    id: "wait",
    title: "Get paid before anyone notices",
    plan: "Say you fooled the page check on a second song. Open a claim there and collect straight away.",
    because: "The claim opened, but it can't pay out during the waiting period. The DJ took the money back.",
    run: (scene) => skipWait(scene, ask),
  },
  {
    id: "real",
    title: "Pretend to be Bicep",
    plan: "Ask our page checker to approve you for Glue, a real song by a real act.",
    because: "We read Bicep's own page just now, and your address isn't on it.",
    run: async ({ thief }) => {
      const { pages } = await api<{ pages: ArtistPage[] }>(`/api/pages/${REAL_SONG}`);
      if (!pages.length) throw new Error("We could not look up Bicep's pages just now. Try again.");
      const refusal = await ask(REAL_SONG, thief.publicKey(), pages[0].url).then(() => null, messageOf);
      if (refusal === null) throw new Error("The page checker approved this. That should never happen.");
      if (!/not there yet/.test(refusal)) throw new Error(refusal);
      return { page: pages[0].url };
    },
  },
];

type Result = Outcome | { page: string } | { problem: string };

export function Steal() {
  const [scene, setSceneState] = useState<Scene | null>(null);
  const [step, setStep] = useState("");
  const [problem, setProblem] = useState("");
  const [running, setRunning] = useState("");
  const [results, setResults] = useState<{ [id: string]: Result }>({});
  const [waiting, setWaiting] = useState(PRIZE);

  async function start() {
    setProblem("");
    try {
      setSceneState(await setScene(setStep));
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setStep("");
    }
  }

  async function run(id: string, work: (scene: Scene) => Promise<Outcome | { page: string }>) {
    if (!scene) return;
    setRunning(id);
    const result = await work(scene).catch((error) => ({ problem: messageOf(error) }));
    setResults((before) => ({ ...before, [id]: result }));
    await usdcAt(songAddress(scene.song)).then((units) => setWaiting(fromUnits(units)), () => {});
    setRunning("");
  }

  async function runAll() {
    for (const attempt of ATTEMPTS) if (!stopped(results[attempt.id])) await run(attempt.id, attempt.run);
  }

  if (!scene) {
    return (
      <section className="hero steal">
        <div className="hero-text">
          <h1>Try to steal this song.</h1>
          <p>We'll pay a made-up song {PRIZE} USDC in test money. Then you get five ways to take it. No wallet needed.</p>
          <div className="actions">
            <button className="button light" disabled={Boolean(step)} onClick={start}>
              {step ? "Setting up…" : "Start"}
            </button>
          </div>
          <p className="steal-step" aria-live="polite">{step}</p>
          {problem && <p className="problem" role="alert">{problem}</p>}
        </div>
        <div className="hero-record">
          <Record isrc="ZZRUN2600005"><strong>{PRIZE} USDC</strong><span>not yours</span></Record>
        </div>
      </section>
    );
  }

  const beaten = ATTEMPTS.filter((attempt) => stopped(results[attempt.id])).length;
  const claimed = results.artist;
  return (
    <section className="heist">
      <aside>
        <div className="heist-record"><Record isrc={scene.song}><strong>{money(waiting)} USDC</strong></Record></div>
        <p className="heist-score" aria-live="polite">
          <strong>{beaten ? `${beaten} of ${ATTEMPTS.length} stopped` : "The money is in place"}</strong>
          {money(waiting)} USDC is {beaten ? "still " : ""}waiting at this song's address.
        </p>
        <p className="heist-links">
          <a href={explorer.tx(scene.paidIn)} target="_blank" rel="noreferrer">See the payment</a>
          <Link href={`/song/${scene.song}`} target="_blank">Open the song</Link>
        </p>
      </aside>
      <div>
        <div className="heist-head">
          <h1>Take the money</h1>
          <button className="button dark" disabled={Boolean(running) || beaten === ATTEMPTS.length} onClick={runAll}>Try all five</button>
        </div>
        <ol className="attempts">
          {ATTEMPTS.map(({ id, title, plan, because, run: work }) => (
            <Row
              key={id}
              title={title}
              text={plan}
              verdict="Refused"
              after={because}
              action="Try it"
              busy={running === id}
              disabled={Boolean(running)}
              result={results[id]}
              onRun={() => run(id, work)}
            />
          ))}
        </ol>
        <div className="attempts artist">
          <Row
            title="Now be the artist"
            text="Use the artist's own approval, sent from the address it names."
            verdict="Accepted"
            after="The claim is open. The artist is paid once the waiting period ends."
            action="Claim as the artist"
            busy={running === "artist"}
            disabled={Boolean(running)}
            result={claimed}
            onRun={() => run("artist", (now) => honestClaim(now, ask))}
          />
        </div>
      </div>
    </section>
  );
}

const stopped = (result?: Result) => Boolean(result && !("problem" in result));

type RowProps = {
  title: string;
  text: string;
  verdict: string;
  after: string;
  action: string;
  busy: boolean;
  disabled: boolean;
  result?: Result;
  onRun: () => void;
};

function Row({ title, text, verdict, after, action, busy, disabled, result, onRun }: RowProps) {
  const Tag = verdict === "Refused" ? "li" : "div";
  return (
    <Tag className="attempt">
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
        <div aria-live="polite">
          {result && !busy && ("problem" in result ? <p className="problem">{result.problem}</p> : (
            <p className="after">{after} <Proof result={result} /></p>
          ))}
        </div>
      </div>
      {stopped(result) ? (
        <strong className={`verdict ${verdict.toLowerCase()}`}>{verdict}</strong>
      ) : (
        <button className="button outline" disabled={disabled} onClick={onRun}>{busy ? "Trying…" : result ? "Try again" : action}</button>
      )}
    </Tag>
  );
}

function Proof({ result }: { result: Outcome | { page: string } }) {
  if ("page" in result) return <Out href={result.page}>See the page we read</Out>;
  return (
    <>
      <Out href={explorer.tx(result.hash)}>See it on Stellar</Out>
      {result.returned && <> <Out href={explorer.tx(result.returned)}>See the DJ's refund</Out></>}
    </>
  );
}

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer">{children}</a>
);
