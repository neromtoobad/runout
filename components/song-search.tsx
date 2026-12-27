"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, messageOf } from "@/lib/api-client.ts";
import type { Match, Track } from "@/lib/deezer.ts";
import { normalizeIsrc } from "@/lib/isrc.ts";
import { Sleeve } from "./sleeve.tsx";

export function SongSearch({ initial }: { initial: string }) {
  const router = useRouter();
  const [found, setFound] = useState<Track[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    void search(initial);
  }, [initial]);

  async function search(input: string) {
    const text = input.trim();
    if (!text) return;
    const isrc = normalizeIsrc(text);
    if (isrc) return router.push(`/song/${isrc}`);
    setBusy(true);
    setProblem("");
    try {
      const { matches } = await api<{ matches: Match[] }>("/api/match", { lines: [{ artist: "", title: text }] });
      setFound([matches[0].track, ...matches[0].others].filter((track): track is Track => Boolean(track)));
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="search big" onSubmit={(event) => { event.preventDefault(); void search(String(new FormData(event.currentTarget).get("q"))); }}>
        <label htmlFor="song">Artist and title, or an ISRC</label>
        <div>
          <input id="song" name="q" defaultValue={initial} placeholder="Bicep Glue" autoComplete="off" />
          <button className="button dark" disabled={busy}>{busy ? "Searching…" : "Search"}</button>
        </div>
      </form>
      {problem && <p className="problem" role="alert">{problem}</p>}
      {found?.length === 0 && <p>No song matched. Try the artist's name and the exact title.</p>}
      {found && found.length > 0 && (
        <div className="sleeves large">
          {found.map((track) => <Sleeve key={track.isrc} isrc={track.isrc} track={track} />)}
        </div>
      )}
    </>
  );
}
