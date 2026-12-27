import { matchLine } from "@/lib/deezer.ts";
import { BadRequest, answer } from "@/lib/http.ts";
import type { SetLine } from "@/lib/parse-set.ts";

/** Small batches keep us under Deezer's limit of 50 requests every 5 seconds. */
const MAX_LINES = 5;

export async function POST(request: Request) {
  return answer(async () => {
    const { lines } = (await request.json()) as { lines?: SetLine[] };
    if (!Array.isArray(lines) || !lines.length || lines.length > MAX_LINES) {
      throw new BadRequest(`Send 1 to ${MAX_LINES} songs at a time.`);
    }
    const clean = lines.map(({ artist, title, isrc }) => ({
      artist: String(artist ?? "").slice(0, 200),
      title: String(title ?? "").slice(0, 200),
      isrc: isrc ? String(isrc) : undefined,
    }));
    return { matches: await Promise.all(clean.map(matchLine)) };
  });
}
