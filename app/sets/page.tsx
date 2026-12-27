import type { Metadata } from "next";
import Link from "next/link";
import { Art } from "@/components/sleeve.tsx";
import { day, money, plural } from "@/lib/format.ts";
import { loadRecentSets } from "@/lib/view.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Paid sets" };

export default async function Sets() {
  const sets = await loadRecentSets(8, 5);
  return (
    <main className="page">
      <h1>Paid sets</h1>
      <p className="lead">Every payment is public. Sets made only of demo songs are not listed.</p>
      {!sets.length && <p className="lead">No recent sets to show. <Link href="/">Pay one</Link></p>}
      <ul className="sets">
        {sets.map((set) => (
          <li key={set.id}>
            <Link href={`/set/${set.id}`}>
              <div>
                <h2>{set.title}</h2>
                <p>{plural(set.songs.length, "song")}, {day(set.paidAt)}</p>
              </div>
              <div className="fan">
                {set.songs.slice(0, 5).map((song, index) => <Art key={index} track={song.track} isrc={song.isrc} />)}
              </div>
              <strong className="amount-tag">{money(set.total)} USDC</strong>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
