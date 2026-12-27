"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type DragEvent, useRef, useState } from "react";
import { api, messageOf } from "@/lib/api-client.ts";
import { MAX_SONGS, type Signer, ensureUsdc, explorer, paySet, splitEvenly, toUnits } from "@/lib/chain.ts";
import type { Match, Track } from "@/lib/deezer.ts";
import { money, plural } from "@/lib/format.ts";
import { type Playlist, type SetLine, decodeSetFile, parsePlaylists } from "@/lib/parse-set.ts";
import { Record } from "./record.tsx";
import { Art, Cover } from "./sleeve.tsx";
import { useWallet } from "./wallet.tsx";

type Item = { key: number; line: SetLine; match: Match | null; track: Track | null; checked: boolean };
type Paid = { id: number; hash: string; songs: Track[]; total: number };

const BATCH = 5;
const MAX_LINES = 120;
/** Bicep, Glue: the first song of the sample set. */
const HERO_SONG = "GBCFB1700229";

export function SetBuilder() {
  const router = useRouter();
  const { signer, choose } = useWallet();
  const picker = useRef<HTMLInputElement>(null);
  const run = useRef(0); // goes up when the set changes, so late answers for an old one are dropped
  const [items, setItems] = useState<Item[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [title, setTitle] = useState("");
  const [total, setTotal] = useState("20");
  const [pasting, setPasting] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [paid, setPaid] = useState<Paid | null>(null);

  const songs = items.filter((item) => item.track);
  const finding = items.some((item) => !item.match);
  const amount = Number(total);
  const each = songs.length ? amount / songs.length : 0;

  function open(text: string, fallbackName: string) {
    const found = parsePlaylists(text);
    setProblem("");
    setPlaylists([]);
    if (!found.length) setProblem("We could not find any songs in that. Try a Rekordbox, Serato, Traktor or M3U file.");
    else if (found.length > 1) setPlaylists(found);
    else void start(found[0].lines, found[0].name || fallbackName);
  }

  function startOver() {
    run.current++;
    setItems([]);
    setProblem("");
  }

  async function start(lines: SetLine[], name: string) {
    const thisRun = ++run.current;
    setPlaylists([]);
    setPaid(null);
    if (lines.length > MAX_LINES) {
      setProblem(`That list has ${lines.length} songs. Choose the one set you played.`);
      return;
    }
    setPasting(false);
    setTitle(name);
    setItems(lines.map((line, key) => ({ key, line, match: null, track: null, checked: false })));
    for (let from = 0; from < lines.length; from += BATCH) {
      const batch = lines.slice(from, from + BATCH);
      const matches = await api<{ matches: Match[] }>("/api/match", { lines: batch })
        .then((result) => result.matches)
        .catch((error): Match[] => {
          if (run.current === thisRun) setProblem(messageOf(error));
          return batch.map((line) => ({ line, track: null, sure: false, others: [] }));
        });
      if (run.current !== thisRun) return;
      setItems((now) =>
        now.map((item) => {
          const match = matches[item.key - from];
          return item.key >= from && match ? { ...item, match, track: match.track, checked: match.sure } : item;
        }),
      );
    }
  }

  async function openFile(file: File | undefined) {
    if (!file) return;
    const text = decodeSetFile(new Uint8Array(await file.arrayBuffer()));
    open(text, file.name.replace(/\.[^.]+$/, ""));
  }

  async function openSample() {
    open(await (await fetch("/sample-set.txt")).text(), "Sample set");
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    void openFile(event.dataTransfer.files[0]);
  }

  const update = (key: number, change: Partial<Item>) =>
    setItems((now) => now.map((item) => (item.key === key ? { ...item, ...change } : item)));
  const remove = (key: number) => setItems((now) => now.filter((item) => item.key !== key));

  async function pay(from: Signer) {
    setProblem("");
    try {
      setBusy("Getting your wallet ready…");
      await ensureUsdc(from, amount);
      setBusy("Paying every song…");
      const shares = splitEvenly(toUnits(amount), songs.length);
      const lines = songs.map((item, index) => ({ isrc: item.track!.isrc, amount: shares[index] }));
      const { value, hash } = await paySet(from, title.trim() || "Untitled set", lines);
      setPaid({ id: value, hash, songs: songs.map((item) => item.track!), total: amount });
      setItems([]);
      router.refresh();
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy("");
    }
  }

  if (paid) {
    return (
      <section className="hero paid">
        <div className="hero-text">
          <h1>{plural(paid.songs.length, "song")} paid.</h1>
          <p>{money(paid.total)} USDC is now waiting at the songs' own addresses, ready for the artists.</p>
          <div className="actions">
            <Link className="button dark" href={`/set/${paid.id}`}>See the set</Link>
            <a className="button outline" href={explorer.tx(paid.hash)} target="_blank" rel="noreferrer">See the payment on Stellar</a>
            <button className="text-button" onClick={() => setPaid(null)}>Pay another set</button>
          </div>
        </div>
        <ul className="paid-covers" aria-hidden="true">
          {paid.songs.slice(0, 9).map((track, index) => (
            <li key={index} style={{ animationDelay: `${index * 70}ms` }}><Art track={track} isrc={track.isrc} /></li>
          ))}
        </ul>
      </section>
    );
  }

  if (!items.length) {
    const asking = pasting || playlists.length > 0;
    return (
      <section
        className={over ? "hero over" : "hero"}
        onDragOver={(event) => { event.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <div className="hero-text">
          <h1>Pay the producers behind your set.</h1>
          <p>Every song gets its share in USDC, even if the artist hasn't signed up.</p>
          {!asking && (
            <div className="actions">
              <button className="button dark" onClick={() => picker.current?.click()}>Choose a set file</button>
              <button className="button outline" onClick={openSample}>Try a sample set</button>
              <button className="text-button" onClick={() => setPasting(true)}>Paste a list</button>
            </div>
          )}
          {problem && <p className="problem" role="alert">{problem}</p>}
          <input
            ref={picker}
            type="file"
            hidden
            accept=".txt,.csv,.m3u,.m3u8,.nml,.xml"
            onChange={(event) => openFile(event.target.files?.[0])}
          />
        </div>
        <div className="hero-record">
          <Record isrc={HERO_SONG}>
            <button onClick={() => picker.current?.click()}>
              <strong>{over ? "Let go to open it" : "Your set goes here"}</strong>
              <span>Rekordbox, Serato, Traktor or M3U</span>
            </button>
          </Record>
        </div>
        {asking && (
          <div className="ask">
            {pasting ? (
              <form action={(form) => open(String(form.get("list")), "Pasted set")}>
                <h2>Paste your list</h2>
                <label htmlFor="list">One song per line, artist first</label>
                <textarea id="list" name="list" rows={8} placeholder="Bicep - Glue" autoFocus />
                <button className="button light">Find these songs</button>
                <button type="button" className="text-button" onClick={() => setPasting(false)}>Cancel</button>
              </form>
            ) : (
              <>
                <h2>Which set did you play?</h2>
                <ul className="choices">
                  {playlists.map((playlist, index) => (
                    <li key={index}>
                      <button onClick={() => start(playlist.lines, playlist.name || "My set")}>
                        {playlist.name || "Unnamed"} <span>{plural(playlist.lines.length, "song")}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <button className="text-button" onClick={() => setPlaylists([])}>Choose another file</button>
              </>
            )}
          </div>
        )}
      </section>
    );
  }

  const unchecked = songs.filter((item) => !item.checked).length;
  const tooMany = songs.length - MAX_SONGS;
  const blocker = finding
    ? `Finding your songs, ${items.length - items.filter((item) => !item.match).length} of ${items.length} checked`
    : !songs.length
      ? "None of these songs were found."
      : tooMany > 0
        ? `One payment covers ${MAX_SONGS} songs. Remove ${tooMany}.`
        : unchecked
          ? `Check ${plural(unchecked, "song")} first.`
          : !(amount > 0)
            ? "Enter an amount."
            : "";

  return (
    <section className="builder">
      <div className="builder-head">
        <label>
          <span>Set name</span>
          <input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <button className="text-button" onClick={startOver}>Start over</button>
      </div>

      <div className="sleeves">
        {items.map((item) => (
          <SetSong
            key={item.key}
            item={item}
            each={each}
            onPick={(track) => update(item.key, { track, checked: true })}
            onRemove={() => remove(item.key)}
          />
        ))}
      </div>

      <div className="pay-bar">
        {finding && (
          <progress aria-label="Songs checked" max={items.length} value={items.filter((item) => item.match).length} />
        )}
        <label className="amount">
          <span>Total for the set</span>
          <span className="amount-field">
            <input inputMode="decimal" value={total} onChange={(event) => setTotal(event.target.value.replace(/[^\d.]/g, ""))} />
            USDC
          </span>
        </label>
        <p aria-live="polite">
          {problem || blocker || busy || `${money(each)} USDC for each of ${plural(songs.length, "song")}. Once an artist has claimed a song, payments to it are final.`}
        </p>
        <button
          className="button dark"
          disabled={Boolean(blocker || busy)}
          onClick={() => (signer ? pay(signer) : choose())}
        >
          {busy ? "Working…" : signer ? `Pay ${money(amount || 0)} USDC` : "Connect wallet to pay"}
        </button>
      </div>
    </section>
  );
}

type SetSongProps = { item: Item; each: number; onPick: (track: Track) => void; onRemove: () => void };

function SetSong({ item, each, onPick, onRemove }: SetSongProps) {
  const { line, match, track, checked } = item;
  const asked = [line.artist, line.title].filter(Boolean).join(" – ");
  if (!match) {
    return (
      <article className="sleeve loading">
        <div className="cover"><div className="blank" /></div>
        <h3>{line.title}</h3>
        <p>{line.artist}</p>
      </article>
    );
  }
  if (!track) {
    return (
      <article className="sleeve missing">
        <div className="cover"><div className="blank">Not found</div></div>
        <h3>{line.title}</h3>
        <p>{line.artist || "No artist given"}</p>
        <button className="text-button" onClick={onRemove}>Remove</button>
      </article>
    );
  }
  const choices = [match.track, ...match.others].filter((other): other is Track => Boolean(other));
  return (
    <article className="sleeve arrive">
      <Cover track={track} isrc={track.isrc} />
      <span className={checked ? "tag" : "tag check"}>{checked ? `${money(each)} USDC` : "Check this"}</span>
      <h3>{track.title}</h3>
      <p>{track.artist}</p>
      {!checked && <p className="asked">Your file says: {asked}</p>}
      <div className="sleeve-actions">
        {!checked && <button className="text-button" onClick={() => onPick(track)}>This is right</button>}
        {choices.length > 1 && (
          <select
            aria-label={`Version of ${track.title}`}
            value={track.isrc}
            onChange={(event) => onPick(choices.find((choice) => choice.isrc === event.target.value)!)}
          >
            {choices.map((choice) => (
              <option key={choice.isrc} value={choice.isrc}>{choice.title} ({choice.artist})</option>
            ))}
          </select>
        )}
        <button className="text-button" onClick={onRemove}>Remove</button>
      </div>
    </article>
  );
}
