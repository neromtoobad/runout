import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CopyLink } from "@/components/copy-link.tsx";
import { Share } from "@/components/share.tsx";
import { Sleeve } from "@/components/sleeve.tsx";
import { explorer } from "@/lib/chain.ts";
import { day, money, plural, shortAddress } from "@/lib/format.ts";
import { findSet } from "@/lib/view.ts";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const set = await findSet((await params).id, 0).catch(() => null);
  return { title: set?.title || "Paid set" };
}

export default async function SetPage({ params }: Props) {
  const set = await findSet((await params).id);
  if (!set) notFound();
  return (
    <main className="page">
      <div className="set-head">
        <div>
          <h1>{set.title}</h1>
          <p className="lead">
            Paid on {day(set.paidAt)} from{" "}
            <a href={explorer.account(set.payer)} target="_blank" rel="noreferrer">{shortAddress(set.payer)}</a>
          </p>
        </div>
        <p className="set-total"><strong>{money(set.total)} USDC</strong> to {plural(set.songs.length, "song")}</p>
        <CopyLink />
      </div>
      <div className="sleeves large">
        {set.songs.map((song, index) => (
          <Sleeve key={index} isrc={song.isrc} track={song.track} tag={`${money(song.amount)} USDC`} />
        ))}
      </div>
      <Share
        title="Share this set"
        text={`Every song in "${set.title}" has been paid: ${money(set.total)} test USDC to ${plural(set.songs.length, "song")}, on Runout. It's a test version, so no real money yet.`}
        path={`/set/${set.id}`}
      />
    </main>
  );
}
