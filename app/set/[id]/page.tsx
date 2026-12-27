import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CopyLink } from "@/components/copy-link.tsx";
import { Sleeve } from "@/components/sleeve.tsx";
import { explorer } from "@/lib/chain.ts";
import { day, money, plural, shortAddress } from "@/lib/format.ts";
import { loadSet } from "@/lib/view.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Paid set" };

export default async function SetPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const set = Number.isInteger(id) && id > 0 && id < 2 ** 32 ? await loadSet(id) : null;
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
    </main>
  );
}
