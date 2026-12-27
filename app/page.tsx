import Link from "next/link";
import { Suspense } from "react";
import { SetBuilder } from "@/components/set-builder.tsx";
import { Sleeve } from "@/components/sleeve.tsx";
import { money } from "@/lib/format.ts";
import { loadRecentSets } from "@/lib/view.ts";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main>
      <SetBuilder />
      <Suspense>
        <RecentlyPaid />
      </Suspense>
      <section className="steps">
        <h2>How it works</h2>
        <ol>
          <li><strong>Every song already has an address.</strong> Each release carries a code called an ISRC. We turn it into one fixed address on Stellar.</li>
          <li><strong>You pay the whole set at once.</strong> One approval sends each song its share. The money waits at the song's address.</li>
          <li><strong>The artist collects.</strong> They show the address on their own website, Bandcamp or SoundCloud. After a waiting period, it pays out.</li>
        </ol>
        <p>Nobody claimed it? You can take your money back. <Link href="/artists">How claims work</Link></p>
      </section>
    </main>
  );
}

async function RecentlyPaid() {
  const sets = await loadRecentSets(3, 10).catch(() => []);
  const songs = new Map(sets.flatMap((set) => set.songs.slice(0, 10)).map((song) => [song.isrc, song]));
  if (!songs.size) return null;
  return (
    <section className="recent">
      <h2>Recently paid</h2>
      <div className="sleeves row">
        {[...songs.values()].slice(0, 10).map((song) => (
          <Sleeve key={song.isrc} isrc={song.isrc} track={song.track} tag={`${money(song.amount)} USDC`} />
        ))}
      </div>
    </section>
  );
}
