/** Which web pages belong to a song's artist, according to MusicBrainz. */
export type PageKind = "website" | "bandcamp" | "soundcloud" | "demo";
export type ArtistPage = { kind: PageKind; url: string; artist: string };

const API = "https://musicbrainz.org/ws/2";
const KINDS: Record<string, PageKind> = {
  "official homepage": "website",
  bandcamp: "bandcamp",
  soundcloud: "soundcloud",
};

type Recording = { title: string; score?: number; "artist-credit": { artist: { id: string; name: string } }[] };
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
      headers: { "User-Agent": process.env.MUSICBRAINZ_USER_AGENT ?? "runout/0.1" },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return (await response.json()) as T;
    if (response.status === 404) return null;
    if (response.status !== 503) break;
    await pause((Number(response.headers.get("retry-after")) || 2) * 1000 + 300);
  }
  throw new Error("MusicBrainz is busy. Try again in a minute.");
}

/** `song` helps when MusicBrainz knows the song but not this code for it. */
export async function findArtistPages(isrc: string, song?: { artist: string; title: string }): Promise<ArtistPage[]> {
  const byCode = await get<{ recordings: Recording[] }>(`/isrc/${isrc}?inc=artist-credits`);
  const recordings = byCode?.recordings ?? (song ? await findByName(song) : []);
  const credits = recordings.flatMap((recording) => recording["artist-credit"]);
  const artists = new Map(credits.map((credit) => [credit.artist.id, credit.artist.name]));

  const pages: ArtistPage[] = [];
  for (const [id, artist] of [...artists].slice(0, 3)) {
    const details = await get<{ relations: Relation[] }>(`/artist/${id}?inc=url-rels`);
    for (const relation of details?.relations ?? []) {
      const kind = KINDS[relation.type];
      if (kind && !relation.ended) pages.push({ kind, url: relation.url.resource, artist });
    }
  }
  return pages;
}

/**
 * Artist and title must both match exactly. If two different artists fit, we
 * return nothing: guessing between namesakes could pay the wrong person.
 */
async function findByName({ artist, title }: { artist: string; title: string }): Promise<Recording[]> {
  const quote = (text: string) => `"${text.replace(/["\\]/g, " ")}"`;
  const query = encodeURIComponent(`recording:${quote(bareTitle(title))} AND artist:${quote(artist)}`);
  const found = await get<{ recordings: Recording[] }>(`/recording?limit=25&query=${query}`);
  const same = (found?.recordings ?? []).filter(
    (recording) =>
      plain(bareTitle(recording.title)) === plain(bareTitle(title)) &&
      recording["artist-credit"].length === 1 &&
      plain(recording["artist-credit"][0].artist.name) === plain(artist),
  );
  const artists = new Set(same.map((recording) => recording["artist-credit"][0].artist.id));
  return artists.size === 1 ? same.slice(0, 1) : [];
}

const bareTitle = (title: string) => title.replace(/\s*\((original|extended)( mix)?\)\s*$/i, "");
const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
