import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Record } from "@/components/record.tsx";
import { Art } from "@/components/sleeve.tsx";
import { Share } from "@/components/share.tsx";
import { SongActions } from "@/components/song-actions.tsx";
import { explorer } from "@/lib/chain.ts";
import type { Track } from "@/lib/deezer.ts";
import { isDemo } from "@/lib/demo.ts";
import { money, plural } from "@/lib/format.ts";
import { formatIsrc, normalizeIsrc } from "@/lib/isrc.ts";
import { findSong } from "@/lib/songs.ts";
import { loadSet, loadSong } from "@/lib/view.ts";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ isrc: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const isrc = normalizeIsrc((await params).isrc);
  const track = isrc && (await findSong(isrc).catch(() => null));
  return { title: track ? `${track.title} by ${track.artist}` : "Song" };
}

export default async function SongPage({ params }: Props) {
  const isrc = normalizeIsrc((await params).isrc);
  if (!isrc) notFound();
  const song = await loadSong(isrc);
  const sets = (await Promise.all(song.sets.slice(0, 5).map((id) => loadSet(id, 0)))).filter((set) => set !== null);

  return (
    <main className="song">
      <div className="stage">
        <Record isrc={isrc} />
        <div className="stage-cover"><Art track={song.track} isrc={isrc} /></div>
      </div>
      <div>
        <h1>{song.track?.title ?? formatIsrc(isrc)}</h1>
        <p className="artist"><ArtistName track={song.track} /></p>
        <p className="waiting"><strong>{money(song.waiting)} USDC</strong> waiting</p>
        <SongActions song={song} />
        {song.track && !isDemo(isrc) && !song.owner && song.waiting > 0 && (
          <Share
            title={`Tell ${song.track.artist}`}
            text={`${money(song.waiting)} test USDC is waiting for "${song.track.title}" by ${song.track.artist} on Runout. It's a test version, so no real money yet.`}
            path={`/song/${isrc}`}
          />
        )}
        <dl className="facts">
          <dt>Song code (ISRC)</dt>
          <dd>{formatIsrc(isrc)}</dd>
          {song.track && !isDemo(isrc) && (
            <>
              <dt>Details and cover from</dt>
              <dd><a href={`https://www.deezer.com/search/${encodeURIComponent(`${song.track.artist} ${song.track.title}`)}`} target="_blank" rel="noreferrer">Deezer</a></dd>
            </>
          )}
          <dt>Song's address</dt>
          <dd><a className="code" href={explorer.contract(song.address)} target="_blank" rel="noreferrer">{song.address}</a></dd>
        </dl>
        {sets.length > 0 && (
          <section>
            <h2>Paid by</h2>
            <ul className="set-list">
              {sets.map((set) => (
                <li key={set.id}>
                  <Link href={`/set/${set.id}`}>{set.title}</Link>
                  <span>{plural(set.songs.length, "song")}</span>
                  <span>{money(set.songs.filter((line) => line.isrc === isrc).reduce((sum, line) => sum + line.amount, 0))} USDC</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

function ArtistName({ track }: { track: Track | null }) {
  if (!track) return "Unknown artist";
  return track.artistId ? <Link href={`/artist/${track.artistId}`}>{track.artist}</Link> : track.artist;
}
