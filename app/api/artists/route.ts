import { searchArtists } from "@/lib/deezer.ts";
import { BadRequest, answer } from "@/lib/http.ts";

export async function GET(request: Request) {
  return answer(async () => {
    const name = new URL(request.url).searchParams.get("q")?.trim().slice(0, 200);
    if (!name) throw new BadRequest("Type an artist's name.");
    return { artists: await searchArtists(name) };
  });
}
