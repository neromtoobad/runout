/** Which web pages belong to a song's artist, according to MusicBrainz. */
export type PageKind = "website" | "bandcamp" | "soundcloud" | "demo";
export type ArtistPage = { kind: PageKind; url: string; artist: string };

const API = "https://musicbrainz.org/ws/2";
const KINDS: Record<string, PageKind> = {
  "official homepage": "website",
  bandcamp: "bandcamp",
  soundcloud: "soundcloud",
};

type Artist = { id: string; name: string };
export type Recording = { "artist-credit": { artist: Artist }[] };
type Relation = { type: string; ended?: boolean; url: { resource: string } };

const ATTEMPTS = 6;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** MusicBrainz asks for at most one request a second, so requests wait in line. */
let line: Promise<unknown> = Promise.resolve();

function get<T>(path: string): Promise<T | null> {
  const turn = line.then(() => request<T>(path));
  line = turn.catch(() => null).then(() => pause(1100));
  return turn;
}

/** When the whole service is busy it answers 503 and says how long to wait. */
async function request<T>(path: string): Promise<T | null> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const response = await fetch(`${API}${path}&fmt=json`, {
      headers: { "User-Agent": process.env.MUSICBRAINZ_USER_AGENT || "runout/0.1" },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return (await response.json()) as T;
    if (response.status === 404) return null;
    if (response.status !== 503) break;
    await pause((Number(response.headers.get("retry-after")) || 2) * 1000 + 300);
  }
  throw new Error("MusicBrainz is busy. Try again in a minute.");
}

/**
 * Pages of the first artist credited on the recording with this exact code.
 *
 * A guest on the song cannot claim it, and we never search by name, because a
 * namesake could then be paid. If the code is listed under two different
 * artists we cannot tell who is right, so nobody can claim it.
 */
export async function findArtistPages(isrc: string): Promise<ArtistPage[]> {
  const found = await get<{ recordings: Recording[] }>(`/isrc/${isrc}?inc=artist-credits`);
  const artist = mainArtist(found?.recordings ?? []);
  if (!artist) return [];
  const details = await get<{ relations: Relation[] }>(`/artist/${artist.id}?inc=url-rels`);
  return (details?.relations ?? []).flatMap((relation) => {
    const kind = KINDS[relation.type];
    return kind && !relation.ended ? [{ kind, url: relation.url.resource, artist: artist.name }] : [];
  });
}

export function mainArtist(recordings: Recording[]): Artist | null {
  const first = recordings.map((recording) => recording["artist-credit"][0]?.artist);
  return first.length && first.every((artist) => artist && artist.id === first[0].id) ? first[0] : null;
}
