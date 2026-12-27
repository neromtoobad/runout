/** Finds songs in Deezer's public catalogue. Used for names, covers and ISRCs. */
import { normalizeIsrc } from "./isrc.ts";
import type { SetLine } from "./parse-set.ts";

export type Track = { isrc: string; title: string; artist: string; artistId: number | null; cover: string | null };
export type Artist = { id: number; name: string; picture: string | null };
export type Match = { line: SetLine; track: Track | null; sure: boolean; others: Track[] };

type DeezerTrack = {
  id: number;
  title: string;
  isrc?: string;
  artist: { id: number; name: string };
  album?: { cover_big?: string };
};
type DeezerArtist = { id: number; name: string; picture_big?: string };
type DeezerAlbum = { id: number; release_date?: string; cover_big?: string };

const API = "https://api.deezer.com";
/** Below this score we still suggest the song but ask the DJ to check it. */
export const SURE = 0.8;
const POSSIBLE = 0.4;

/** Deezer's code for more than 50 requests in 5 seconds. */
const TOO_MANY = 4;
const BUSY_MS = 5000;
const ATTEMPTS = 4;

async function get<T>(path: string, attempt = 1): Promise<T | null> {
  // Deezer says "too busy" with a 200, which the cache keeps, so each retry needs its own address.
  const retry = attempt > 1 ? `${path.includes("?") ? "&" : "?"}attempt=${attempt}` : "";
  const response = await fetch(API + path + retry, {
    signal: AbortSignal.timeout(8000),
    next: { revalidate: 3600 }, // brief on purpose: Deezer does not allow keeping a copy of its catalogue
  } as RequestInit);
  if (!response.ok) throw new Error(`The song catalogue answered ${response.status}.`);
  const body = (await response.json()) as T & { error?: { code: number; message?: string } };
  if (!body.error) return body;
  if (body.error.code === 800) return null; // no such song
  if (body.error.code === TOO_MANY && attempt < ATTEMPTS) {
    // A cached "too busy" is old news. Only wait if Deezer said it just now.
    const age = Date.now() - Date.parse(response.headers.get("date") ?? "");
    if (!(age > BUSY_MS)) await new Promise((resolve) => setTimeout(resolve, BUSY_MS / 3));
    return get(path, attempt + 1);
  }
  throw new Error(body.error.message || "The song catalogue is busy.");
}

function toTrack(raw: DeezerTrack): Track | null {
  const isrc = normalizeIsrc(raw.isrc ?? "");
  if (!isrc) return null;
  return { isrc, title: raw.title, artist: raw.artist.name, artistId: raw.artist.id, cover: raw.album?.cover_big ?? null };
}

export async function trackByIsrc(isrc: string): Promise<Track | null> {
  const raw = await get<DeezerTrack>(`/track/isrc:${isrc}`);
  return raw && toTrack({ ...raw, isrc });
}

export async function matchLine(line: SetLine): Promise<Match> {
  if (line.isrc) {
    const track = await trackByIsrc(line.isrc);
    return { line, track, sure: Boolean(track), others: [] };
  }
  const query = encodeURIComponent(searchText(line));
  const found = (await get<{ data: DeezerTrack[] }>(`/search?limit=8&q=${query}`))?.data ?? [];
  const ranked = found
    .map((raw) => ({ raw, score: similarity(line, raw) }))
    .filter((candidate) => candidate.score >= POSSIBLE)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  // Search results do not always carry the ISRC, so ask for each song that lacks one.
  const tracks = await Promise.all(
    ranked.map(async ({ raw }) => toTrack(raw.isrc ? raw : ((await get<DeezerTrack>(`/track/${raw.id}`)) ?? raw))),
  );
  const unique = [...new Map(tracks.filter((t) => t !== null).map((t) => [t.isrc, t])).values()];
  return { line, track: unique[0] ?? null, sure: (ranked[0]?.score ?? 0) >= SURE, others: unique.slice(1) };
}

const toArtist = ({ id, name, picture_big }: DeezerArtist): Artist => ({ id, name, picture: picture_big ?? null });

export async function artistById(id: number): Promise<Artist | null> {
  const raw = await get<DeezerArtist>(`/artist/${id}`);
  return raw && toArtist(raw);
}

export async function searchArtists(name: string): Promise<Artist[]> {
  const found = await get<{ data: DeezerArtist[] }>(`/search/artist?limit=5&q=${encodeURIComponent(name)}`);
  return (found?.data ?? []).filter((artist) => overlap(name, artist.name) >= SURE).slice(0, 3).map(toArtist);
}

/** Newest releases we read for one artist. Each is one request, and Deezer allows 50 every 5 seconds. */
export const MAX_RELEASES = 40;
const AT_ONCE = 8;

/**
 * Every song on an artist's newest releases, once each. Songs where they are
 * only a guest are left out, because only the main artist can claim one.
 */
export async function songsBy(artistId: number): Promise<{ tracks: Track[]; releases: number; total: number }> {
  const albums = (await get<{ data: DeezerAlbum[] }>(`/artist/${artistId}/albums?limit=100`))?.data ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const out = albums.filter(({ release_date }) => !release_date || release_date <= today);
  const newest = out
    .sort((a, b) => (b.release_date ?? "").localeCompare(a.release_date ?? ""))
    .slice(0, MAX_RELEASES);
  const songs = new Map<string, Track>();
  for (let start = 0; start < newest.length; start += AT_ONCE) {
    const group = newest.slice(start, start + AT_ONCE);
    const lists = await Promise.all(group.map(({ id }) => get<{ data: DeezerTrack[] }>(`/album/${id}/tracks?limit=100`)));
    lists.forEach((list, index) => {
      for (const raw of list?.data ?? []) {
        const track = raw.artist.id === artistId ? toTrack({ ...raw, album: group[index] }) : null;
        if (track) songs.set(track.isrc, track); // an older release wins, so songs keep their first cover
      }
    });
  }
  return { tracks: [...songs.values()], releases: newest.length, total: out.length };
}

/** "Original Mix" and "feat." are noise to a search engine. Remix names are not. */
function searchText({ artist, title }: SetLine): string {
  return `${artist} ${title}`
    .replace(/\((original|extended|club)( mix)?\)/gi, "")
    .replace(/\b(feat|ft|featuring)\b\.?/gi, "")
    .replace(/[()[\]&,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function words(text: string): Set<string> {
  const plain = text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const noise = new Set(["original", "mix", "feat", "ft", "featuring", "the", "and", "extended"]);
  return new Set((plain.match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !noise.has(word)));
}

/** Shared words over all words, so a missing "Remix" costs as much as an extra one. */
function overlap(a: string, b: string): number {
  const [left, right] = [words(a), words(b)];
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared / (left.size + right.size - shared || 1);
}

export function similarity(line: SetLine, raw: { title: string; artist: { name: string } }): number {
  if (!line.artist) return overlap(line.title, `${raw.artist.name} ${raw.title}`);
  return Math.min(overlap(line.title, raw.title), Math.max(overlap(line.artist, raw.artist.name), artistInside(line, raw)));
}

/** "Bicep, Clara La San" against a catalogue entry that lists only "Bicep". */
function artistInside(line: SetLine, raw: { artist: { name: string } }): number {
  // Whole names only: "Prince Paul" is not "Prince".
  const names = line.artist.split(/\s*[,&]\s*|\s+(?:feat|ft|featuring|vs|x|and)\.?\s+/i);
  return names.some((name) => overlap(name, raw.artist.name) === 1) ? 0.9 : 0;
}
