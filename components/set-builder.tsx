"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type DragEvent, useRef, useState } from "react";
import { api, messageOf } from "@/lib/api-client.ts";
import { MAX_SONGS, type Signer, ensureUsdc, explorer, paySet, toUnits } from "@/lib/chain.ts";
import type { Match, Track } from "@/lib/deezer.ts";
import { money, plural } from "@/lib/format.ts";
import { type SetLine, decodeSetFile, parseSet } from "@/lib/parse-set.ts";
import { Cover } from "./sleeve.tsx";
import { useWallet } from "./wallet.tsx";

type Item = { key: number; line: SetLine; match: Match | null; track: Track | null; checked: boolean };
type Paid = { id: number; hash: string; songs: number; total: number };

const BATCH = 5;

export function SetBuilder() {
  const router = useRouter();
  const { signer, choose } = useWallet();
  const picker = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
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

  async function start(lines: SetLine[], name: string) {
    setProblem("");
    setPaid(null);
    if (!lines.length) {
      setProblem("We could not find any songs in that. Try a Rekordbox, Serato, Traktor or M3U file.");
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
          setProblem(messageOf(error));
          return batch.map((line) => ({ line, track: null, sure: false, others: [] }));
        });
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
    await start(parseSet(text), file.name.replace(/\.[^.]+$/, ""));
  }

  async function openSample() {
    await start(parseSet(await (await fetch("/sample-set.txt")).text()), "Sample set");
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
      const lines = songs.map((item) => ({ isrc: item.track!.isrc, amount: toUnits(each) }));
      const { value, hash } = await paySet(from, title.trim() || "Untitled set", lines);
      setPaid({ id: value, hash, songs: songs.length, total: amount });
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
        <div>
          <h1>{plural(paid.songs, "song")} paid.</h1>
          <p>{money(paid.total)} USDC is now sitting at the songs' own addresses, ready for the artists.</p>
        </div>
        <div className="actions">
          <Link className="button dark" href={`/set/${paid.id}`}>See the set</Link>
          <a className="button outline" href={explorer.tx(paid.hash)} target="_blank" rel="noreferrer">See the payment on Stellar</a>
          <button className="text-button" onClick={() => setPaid(null)}>Pay another set</button>
        </div>
      </section>
    );
  }

  if (!items.length) {
    return (
      <section className="hero">
        <div>
          <h1>Pay the producers behind your set.</h1>
          <p>Every song gets its share in USDC, even if the artist hasn't signed up.</p>
        </div>
        <div
          className={over ? "drop over" : "drop"}
          onDragOver={(event) => { event.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
        >
          {pasting ? (
            <form action={(form) => start(parseSet(String(form.get("list"))), "Pasted set")}>
              <label htmlFor="list">One song per line, artist first</label>
              <textarea id="list" name="list" rows={6} placeholder="Bicep - Glue" autoFocus />
              <button className="button light">Find these songs</button>
            </form>
          ) : (
            <>
              <h2>Drop in your Rekordbox, Serato or Traktor history</h2>
              <button className="button light" onClick={() => picker.current?.click()}>Choose a set file</button>
              <p>
                <button className="text-button" onClick={() => setPasting(true)}>Paste a list</button>
                <button className="text-button" onClick={openSample}>Try a sample set</button>
              </p>
            </>
          )}
          <input
            ref={picker}
            type="file"
            hidden
            accept=".txt,.csv,.m3u,.m3u8,.nml,.xml"
            onChange={(event) => openFile(event.target.files?.[0])}
          />
          {problem && <p className="problem" role="alert">{problem}</p>}
        </div>
      </section>
    );
  }

  const unchecked = songs.filter((item) => !item.checked).length;
  const tooMany = songs.length - MAX_SONGS;
  const blocker = finding
    ? "Finding your songs…"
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
        <button className="text-button" onClick={() => setItems([])}>Start over</button>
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
        <label className="amount">
          <span>Total for the set</span>
          <span className="amount-field">
            <input inputMode="decimal" value={total} onChange={(event) => setTotal(event.target.value.replace(/[^\d.]/g, ""))} />
            USDC
          </span>
        </label>
        <p aria-live="polite">
          {problem || blocker || busy || `${money(each)} USDC for each of ${plural(songs.length, "song")}`}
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
    <article className="sleeve">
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
