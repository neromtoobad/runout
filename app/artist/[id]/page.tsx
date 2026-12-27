import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Share } from "@/components/share.tsx";
import { Sleeve } from "@/components/sleeve.tsx";
import { money, plural } from "@/lib/format.ts";
import { findArtist } from "@/lib/view.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UNPAID_SHOWN = 12;

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const artist = await findArtist((await params).id).catch(() => null);
  return { title: artist?.name ?? "Artist" };
}

export default async function ArtistPage({ params }: Props) {
  const artist = await findArtist((await params).id);
  if (!artist) notFound();
  const { name, picture, waiting, paid, unpaid, releases } = artist;
  return (
    <main className="page">
      <div className="artist-head">
        {picture && <img src={picture} alt="" width={500} height={500} />}
        <div>
          <h1>{name}</h1>
          <p className="waiting"><strong>{money(waiting)} USDC</strong> waiting</p>
          <p className="lead">
            {paid.length
              ? `${plural(paid.length, "song")} paid so far. Are you ${name}? Open a song to claim it.`
              : "No DJ has paid for these songs yet."}
          </p>
        </div>
      </div>

      {paid.length > 0 && (
        <div className="sleeves large">
          {paid.map(({ track, waiting: held, owner }) => (
            <Sleeve key={track.isrc} isrc={track.isrc} track={track} tag={owner && !held ? "Collected" : `${money(held)} USDC`} />
          ))}
        </div>
      )}

      {waiting > 0 && (
        <Share
          title={`Tell ${name}`}
          text={`${money(waiting)} test USDC is waiting for ${name} on Runout. It's a test version, so no real money yet.`}
          path={`/artist/${artist.id}`}
        />
      )}

      {unpaid.length > 0 && (
        <section className="unpaid">
          <h2>Not paid yet</h2>
          <div className="sleeves">
            {unpaid.slice(0, UNPAID_SHOWN).map((track) => <Sleeve key={track.isrc} isrc={track.isrc} track={track} />)}
          </div>
        </section>
      )}

      <p className="checked">
        We checked {plural(paid.length + unpaid.length, "song")} on{" "}
        {releases.read < releases.total ? `their ${releases.read} newest releases` : plural(releases.read, "release")}, as
        listed on Deezer. Songs where they are a guest are not counted.{" "}
        <Link href="/find">Look up one song</Link>
      </p>
    </main>
  );
}
