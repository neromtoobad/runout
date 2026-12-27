import { notFound } from "next/navigation";
import { cardSize, drawCard } from "@/lib/card.tsx";
import { money, plural } from "@/lib/format.ts";
import { findSet } from "@/lib/view.ts";

export const dynamic = "force-dynamic";
export const alt = "A DJ set whose songs have been paid on Runout";
export const size = cardSize;
export const contentType = "image/png";

const COVERS = 9;

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const set = await findSet((await params).id, COVERS);
  if (!set) notFound();
  return drawCard({
    background: "lime",
    amount: `${money(set.total)} USDC`,
    link: `paid to ${plural(set.songs.length, "song")} in`,
    title: set.title || "a DJ set",
    art: { kind: "set", pictures: set.songs.slice(0, COVERS).map((song) => song.track?.cover ?? null) },
  });
}
