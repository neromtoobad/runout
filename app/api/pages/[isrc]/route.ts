import { findArtistPages } from "@/lib/artist-pages.ts";
import { isDemo } from "@/lib/demo.ts";
import { answer } from "@/lib/http.ts";
import { findSong, requireIsrc } from "@/lib/songs.ts";

export const maxDuration = 60;

/** The pages where this song's artist can prove who they are. */
export async function GET(_: Request, { params }: { params: Promise<{ isrc: string }> }) {
  const { isrc } = await params;
  return answer(async () => {
    const code = requireIsrc(isrc);
    if (isDemo(code)) return { pages: [] };
    return { pages: await findArtistPages(code, (await findSong(code)) ?? undefined) };
  });
}
