import { answer } from "@/lib/http.ts";
import { findSong, requireIsrc } from "@/lib/songs.ts";

export async function GET(_: Request, { params }: { params: Promise<{ isrc: string }> }) {
  const { isrc } = await params;
  return answer(async () => ({ song: await findSong(requireIsrc(isrc)) }), {
    "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
  });
}
