import Link from "next/link";
import type { ReactNode } from "react";
import type { Track } from "@/lib/deezer.ts";
import { formatIsrc } from "@/lib/isrc.ts";

const PLAIN = ["#ff5fa2", "#6fd3ff", "#ffb84d", "#b9a2ff"];

/** Album art, or a coloured block with the end of the song's code. */
export function Art({ track, isrc }: { track: Track | null; isrc: string }) {
  return track?.cover ? (
    <img src={track.cover} alt="" width={500} height={500} loading="lazy" />
  ) : (
    <div className="blank" style={{ background: PLAIN[Number(isrc.slice(-2)) % PLAIN.length] }}>{isrc.slice(-5)}</div>
  );
}

/** Album art in a sleeve. The record slides out on hover. */
export function Cover({ track, isrc }: { track: Track | null; isrc: string }) {
  return (
    <div className="cover">
      <div className="disc" aria-hidden="true" />
      <Art track={track} isrc={isrc} />
    </div>
  );
}

type Props = { isrc: string; track: Track | null; tag?: ReactNode };

export function Sleeve({ isrc, track, tag }: Props) {
  return (
    <article className="sleeve">
      <Link href={`/song/${isrc}`} className="sleeve-link">
        <Cover track={track} isrc={isrc} />
        {tag && <span className="tag">{tag}</span>}
        <h3>{track?.title ?? formatIsrc(isrc)}</h3>
        <p>{track?.artist ?? "Unknown artist"}</p>
      </Link>
    </article>
  );
}
