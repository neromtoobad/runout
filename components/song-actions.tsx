"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { api, messageOf } from "@/lib/api-client.ts";
import type { ArtistPage } from "@/lib/artist-pages.ts";
import {
  type SignedPageCheck,
  claimSong,
  deployment,
  ensureUsdc,
  explorer,
  finishClaim,
  fromUnits,
  registry,
  takeBack,
  withdraw,
} from "@/lib/chain.ts";
import { isDemo } from "@/lib/demo.ts";
import { day, money, shortAddress } from "@/lib/format.ts";
import type { SongView } from "@/lib/view.ts";
import { useWallet } from "./wallet.tsx";

type Done = { text: string; hash: string };
type Run = (label: string, work: () => Promise<Done>) => Promise<void>;

/** Everything a person can do on a song, depending on who they are and its state. */
export function SongActions({ song }: { song: SongView }) {
  const router = useRouter();
  const { signer, choose } = useWallet();
  const [working, setWorking] = useState("");
  const [refreshing, startRefresh] = useTransition();
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [mine, setMine] = useState<{ amount: number; refundAt: number } | null>(null);
  const now = useNow(song.loadedAt);

  const busy = working || (refreshing ? "Updating this page…" : "");
  const address = signer?.address;
  const loadMine = useCallback(async () => {
    if (!address) return setMine(null);
    const payment = (await registry().payment({ isrc: song.isrc, payer: address })).result;
    setMine(payment ? { amount: fromUnits(payment.amount), refundAt: Number(payment.last_paid) + deployment.refundSecs } : null);
  }, [address, song.isrc]);

  useEffect(() => {
    loadMine().catch(() => setMine(null));
  }, [loadMine]);

  const run: Run = async (label, work) => {
    setWorking(label);
    setProblem("");
    setDone(null);
    try {
      setDone(await work());
      await loadMine();
      startRefresh(() => router.refresh());
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setWorking("");
    }
  };

  const secondsLeft = song.claim ? song.claim.readyAt - now : 0;
  const isOwner = Boolean(address && address === song.owner);
  // Anyone may claim, except someone who already owns the song or holds the open claim.
  const canClaim = !address || address !== (song.claim ? song.claim.payee : song.owner);
  const canTakeBack = Boolean(mine) && !song.owner && ((song.claim && secondsLeft > 0) || now >= mine!.refundAt);

  return (
    <div className="song-actions">
      {song.owner && !song.claim && (
        <section className="panel">
          <h2>{isOwner ? "This song is yours" : "The artist has claimed this song"}</h2>
          <p>
            It belongs to{" "}
            <a href={explorer.account(song.owner)} target="_blank" rel="noreferrer">{shortAddress(song.owner)}</a>. New
            payments wait here for them to collect, and cannot be taken back.
          </p>
          {isOwner && signer && song.waiting > 0 && (
            <button
              className="button dark"
              disabled={Boolean(busy)}
              onClick={() => run("Collecting…", async () => {
                const { value, hash } = await withdraw(signer, song.isrc);
                return { text: `${money(fromUnits(value))} USDC is in your wallet.`, hash };
              })}
            >
              Collect {money(song.waiting)} USDC
            </button>
          )}
        </section>
      )}

      {song.claim && (
        <section className="panel">
          <h2>
            {secondsLeft <= 0
              ? "This claim is ready to pay out"
              : `${song.claim.payee === address ? "You are" : "Someone is"} claiming this song`}
          </h2>
          <p>
            {shortAddress(song.claim.payee)} proved they control{" "}
            <a href={song.claim.proof} target="_blank" rel="noreferrer">{hostOf(song.claim.proof)}</a>.{" "}
            {song.owner
              ? "Until now it belonged to someone else, who cannot collect while this claim is open."
              : secondsLeft > 0
              ? "Anyone who paid this song can take their money back until the timer ends."
              : "The money can only go to that address."}
          </p>
          {secondsLeft > 0 ? (
            <p className="timer" role="timer">{clock(secondsLeft)}</p>
          ) : (
            <button
              className="button dark"
              disabled={Boolean(busy)}
              onClick={() => (signer ? run("Paying out…", async () => {
                const { value, hash } = await finishClaim(signer, song.isrc);
                return { text: `${money(fromUnits(value))} USDC paid to the artist.`, hash };
              }) : choose())}
            >
              {signer ? `Pay out ${money(song.waiting)} USDC` : "Connect wallet to pay out"}
            </button>
          )}
        </section>
      )}

      {canClaim && <ClaimPanel song={song} busy={busy} run={run} />}

      {mine && mine.amount > 0 && !song.owner && (
        <section className="panel quiet">
          <h2>You paid {money(mine.amount)} USDC</h2>
          {canTakeBack ? (
            <button
              className="button outline"
              disabled={Boolean(busy)}
              onClick={() => signer && run("Returning your money…", async () => {
                const { value, hash } = await takeBack(signer, song.isrc);
                return { text: `${money(fromUnits(value))} USDC is back in your wallet.`, hash };
              })}
            >
              Take it back
            </button>
          ) : (
            <p>If nobody has claimed it by {day(mine.refundAt)}, you can take it back here.</p>
          )}
        </section>
      )}

      <div aria-live="polite">
        {busy && <p className="status">{busy}</p>}
        {problem && <p className="problem" role="alert">{problem}</p>}
        {done && !busy && (
          <p className="status good">
            {done.text}{" "}
            <a href={explorer.tx(done.hash)} target="_blank" rel="noreferrer">See it on Stellar</a>
          </p>
        )}
      </div>
    </div>
  );
}

const PAGE_NAMES = { website: "Website", bandcamp: "Bandcamp", soundcloud: "SoundCloud", demo: "Demo page" };

function ClaimPanel({ song, busy, run }: { song: SongView; busy: string; run: Run }) {
  const { signer, choose } = useWallet();
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState<ArtistPage[] | null>(null);
  const [chosen, setChosen] = useState<ArtistPage | null>(null);
  const [problem, setProblem] = useState("");
  const demo = isDemo(song.isrc);

  async function begin() {
    setOpen(true);
    if (demo || pages) return;
    setProblem("");
    try {
      const found = (await api<{ pages: ArtistPage[] }>(`/api/pages/${song.isrc}`)).pages;
      setPages(found);
      setChosen(found[0] ?? null);
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  const claim = () =>
    signer &&
    run("Reading your page…", async () => {
      const check = await api<SignedPageCheck>("/api/check-page", {
        isrc: song.isrc,
        payee: signer.address,
        url: chosen?.url,
      });
      await ensureUsdc(signer, 0); // the payout fails if the wallet cannot hold USDC
      const { hash } = await claimSong(signer, song.isrc, check);
      return { text: "Your page has been checked. If a timer is running, come back when it ends to collect the money.", hash };
    });

  if (!open) {
    return (
      <section className="panel">
        <h2>{song.claim || song.owner ? "Is this really your song?" : "Is this your song?"}</h2>
        <p>
          {song.claim || song.owner
            ? "Show us your address on your own page. The newest check replaces the wrong claim."
            : "Show us a page you control and the money is yours."}
        </p>
        <button className="button dark" onClick={begin}>Claim this song</button>
      </section>
    );
  }
  if (!signer) {
    return (
      <section className="panel">
        <h2>Where should the money go?</h2>
        <p>Connect the wallet you want to be paid in.</p>
        <button className="button dark" onClick={choose}>Connect wallet</button>
      </section>
    );
  }
  if (demo) {
    return (
      <section className="panel">
        <h2>Claim as the demo artist</h2>
        <p>This made-up artist has a page here that shows your wallet's address, so the check will pass.</p>
        <button className="button dark" disabled={Boolean(busy)} onClick={claim}>Check the page and claim</button>
      </section>
    );
  }
  if (problem) {
    return (
      <section className="panel">
        <h2>We could not look up this artist</h2>
        <p className="problem" role="alert">{problem}</p>
        <button className="button outline" onClick={begin}>Try again</button>
      </section>
    );
  }
  if (!pages) {
    return (
      <section className="panel" aria-busy="true">
        <h2>Looking up the artist's pages…</h2>
        <p>This can take about 15 seconds.</p>
      </section>
    );
  }
  if (!chosen) {
    return (
      <section className="panel">
        <h2>No pages listed for this artist</h2>
        <p>
          We use MusicBrainz, a free public music database. Add your website, Bandcamp or SoundCloud to your artist entry
          on <a href="https://musicbrainz.org" target="_blank" rel="noreferrer">musicbrainz.org</a>, then come back.
        </p>
      </section>
    );
  }
  return (
    <section className="panel">
      <h2>Prove it on a page you control</h2>
      <fieldset className="pages">
        <legend>Pages listed for {chosen.artist}</legend>
        {pages.map((page) => (
          <label key={page.url}>
            <input type="radio" name="page" checked={page === chosen} onChange={() => setChosen(page)} />
            <strong>{PAGE_NAMES[page.kind]}</strong> {hostOf(page.url)}
          </label>
        ))}
      </fieldset>
      <p>
        {chosen.kind === "website"
          ? "Add this line inside the <head> of that page:"
          : "Paste your address anywhere in your bio there:"}
      </p>
      <CopyLine text={chosen.kind === "website" ? `<meta name="stellar-address" content="${signer.address}">` : signer.address} />
      <button className="button dark" disabled={Boolean(busy)} onClick={claim}>Check my page</button>
    </section>
  );
}

function CopyLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
  }
  return (
    <div className="copy-line">
      <code>{text}</code>
      <button className="text-button" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

function useNow(start: number): number {
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function clock(seconds: number): string {
  const [days, hours, minutes] = [Math.floor(seconds / 86_400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60];
  if (days) return `${days}d ${hours}h`;
  return [hours, minutes, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":").replace(/^00:/, "");
}

function hostOf(url: string): string {
  const { host, pathname } = new URL(url);
  return host.replace(/^www\./, "") + (pathname === "/" ? "" : pathname);
}
