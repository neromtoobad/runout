import Link from "next/link";
import { findSong } from "@/lib/songs.ts";
import { BioCard } from "./bio-card.tsx";
import { Record } from "./record.tsx";
import { Art } from "./sleeve.tsx";

/** Four songs from the sample set, so the example uses real names and codes. */
const EXAMPLE = ["GBCFB1700229", "UKLTE2100202", "GBXNG2051002", "GBCFB1604707"];

export async function HowItWorks() {
  const tracks = await Promise.all(EXAMPLE.map((isrc) => findSong(isrc).catch(() => null)));
  return (
    <section className="how">
      <h2>How it works</h2>
      <div className="how-grid">
        <article className="how-set">
          <ul className="picture" aria-hidden="true">
            {tracks.map((track, index) => track && (
              <li key={track.isrc}>
                <Art track={track} isrc={EXAMPLE[index]} />
                <span><strong>{track.title}</strong>{track.artist}</span>
                <b>2 USDC</b>
              </li>
            ))}
          </ul>
          <h3>You drop in the set you played</h3>
          <p>We match every song in the file, and you check any we're unsure about. One approval pays them all.</p>
        </article>
        <article className="how-record">
          <div className="picture"><Record isrc={EXAMPLE[0]} /></div>
          <h3>The money waits at each song's own address</h3>
          <p>Every release carries a code called an ISRC. We turn that code into one fixed address on Stellar.</p>
        </article>
        <article className="how-claim">
          <div className="picture"><BioCard /></div>
          <h3>The artist proves who they are and collects</h3>
          <p>They show their address on their own website, Bandcamp or SoundCloud. After a waiting period, it pays out.</p>
        </article>
      </div>
      <p className="how-note">Nobody claimed it? You can take your money back. <Link href="/artists">How claims work</Link></p>
    </section>
  );
}
