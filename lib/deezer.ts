/** Finds songs in Deezer's public catalogue. Used for names, covers and ISRCs. */
import { normalizeIsrc } from "./isrc.ts";
import type { SetLine } from "./parse-set.ts";

export type Track = { isrc: string; title: string; artist: string; cover: string | null };
export type Match = { line: SetLine; track: Track | null; sure: boolean; others: Track[] };

type DeezerTrack = {
  id: number;
  title: string;
  isrc?: string;
  artist: { name: string };
  album?: { cover_big?: string };
};

const API = "https://api.deezer.com";
/** Below this score we still suggest the song but ask the DJ to check it. */
export const SURE = 0.8;
const POSSIBLE = 0.4;

async function get<T>(path: string): Promise<T | null> {
  const response = await fetch(API + path, {
    signal: AbortSignal.timeout(8000),
    next: { revalidate: 3600 }, // brief on purpose: Deezer does not allow keeping a copy of its catalogue
  } as RequestInit);
  if (!response.ok) throw new Error(`The song catalogue answered ${response.status}.`);
  const body = (await response.json()) as T & { error?: { code: number; message?: string } };
  if (!body.error) return body;
  if (body.error.code === 800) return null; // no such song
  throw new Error(body.error.message || "The song catalogue is busy.");
}

function toTrack(raw: DeezerTrack): Track | null {
  const isrc = normalizeIsrc(raw.isrc ?? "");
  if (!isrc) return null;
  return { isrc, title: raw.title, artist: raw.artist.name, cover: raw.album?.cover_big ?? null };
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
