import { demoTrack, isDemo } from "./demo.ts";
import { type Track, trackByIsrc } from "./deezer.ts";
import { BadRequest } from "./http.ts";
import { normalizeIsrc } from "./isrc.ts";

export function requireIsrc(input: string): string {
  const isrc = normalizeIsrc(input);
  if (!isrc) throw new BadRequest("That is not a valid song code.");
  return isrc;
}

export async function findSong(isrc: string): Promise<Track | null> {
  return isDemo(isrc) ? demoTrack(isrc) : trackByIsrc(isrc);
}
