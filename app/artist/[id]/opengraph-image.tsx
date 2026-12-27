import { notFound } from "next/navigation";
import { cardSize, drawCard } from "@/lib/card.tsx";
import { money, plural } from "@/lib/format.ts";
import { findArtist } from "@/lib/view.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const alt = "What is waiting for this artist on Runout";
export const size = cardSize;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const artist = await findArtist((await params).id);
  if (!artist) notFound();
  return drawCard({
    background: "lime",
    amount: `${money(artist.waiting)} USDC`,
    link: "is waiting for",
    title: artist.name,
    under: artist.paid.length ? `${plural(artist.paid.length, "song")} paid by DJs` : undefined,
    art: { kind: "artist", pictures: [artist.picture] },
  });
}
