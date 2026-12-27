import Link from "next/link";
import { money } from "@/lib/format.ts";
import { loadRecentSets } from "@/lib/view.ts";
import { Sleeve } from "./sleeve.tsx";

const SONGS = 10;

export async function RecentlyPaid() {
  const sets = await loadRecentSets(3, SONGS).catch(() => []);
  const songs = new Map(sets.flatMap((set) => set.songs.slice(0, SONGS)).map((song) => [song.isrc, song]));
  if (!songs.size) return null;
  return (
    <section className="recent">
      <div className="section-head">
        <h2>Recently paid</h2>
        <Link href="/sets">See all paid sets</Link>
      </div>
      <div className="sleeves row">
        {[...songs.values()].slice(0, SONGS).map((song) => (
          <Sleeve key={song.isrc} isrc={song.isrc} track={song.track} tag={`${money(song.amount)} USDC`} />
        ))}
      </div>
    </section>
  );
}
