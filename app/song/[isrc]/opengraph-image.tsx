import { notFound } from "next/navigation";
import { cardSize, drawCard } from "@/lib/card.tsx";
import { money } from "@/lib/format.ts";
import { formatIsrc, normalizeIsrc } from "@/lib/isrc.ts";
import { loadSong } from "@/lib/view.ts";

export const dynamic = "force-dynamic";
export const alt = "What is waiting for this song on Runout";
export const size = cardSize;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ isrc: string }> }) {
  const isrc = normalizeIsrc((await params).isrc);
  if (!isrc) notFound();
  const { track, waiting } = await loadSong(isrc);
  return drawCard({
    background: "pink",
    amount: `${money(waiting)} USDC`,
    link: "is waiting for",
    title: track?.title ?? formatIsrc(isrc),
    under: track ? `by ${track.artist}` : undefined,
    art: { kind: "record", pictures: [track?.cover ?? null] },
  });
}
