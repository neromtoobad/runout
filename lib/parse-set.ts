/**
 * Reads the set files DJ software exports and returns the songs in order. A
 * library export can hold many playlists, so the DJ picks the one they played.
 *
 * Supported: Rekordbox playlist or history (.txt, .xml), Serato history (.csv),
 * Traktor (.nml), M3U playlists, and plain "Artist - Title" lists.
 */
export type SetLine = { artist: string; title: string; isrc?: string };
export type Playlist = { name: string; lines: SetLine[] };

import { normalizeIsrc } from "./isrc.ts";

/** Rekordbox writes UTF-16 text files; everything else is UTF-8. */
export function decodeSetFile(bytes: Uint8Array): string {
  const [a, b] = bytes;
  if (a === 0xff && b === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (a === 0xfe && b === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
}

/** `name` is empty when the file does not say. */
export function parsePlaylists(text: string): Playlist[] {
  const body = text.replace(/^\uFEFF/, "").trim();
  const playlists = /<NML[\s>]/i.test(body)
    ? parseTraktor(body)
    : /<DJ_PLAYLISTS[\s>]/i.test(body)
      ? parseRekordboxXml(body)
      : [{ name: "", lines: parseList(body) }];
  return playlists
    .map(({ name, lines }) => ({ name, lines: lines.filter((line) => line.title) }))
    .filter((playlist) => playlist.lines.length);
}

function parseList(body: string): SetLine[] {
  if (/^#EXTM3U|^#EXTINF/im.test(body)) return parseM3u(body);
  return parseTable(body) ?? parsePlain(body);
}

const COLUMNS = {
  title: ["track title", "title", "name", "song", "track"],
  artist: ["artist", "artists"],
  isrc: ["isrc"],
};

/** Tab or comma separated export with a header row. Null if there is no such header. */
function parseTable(body: string): SetLine[] | null {
  const rows = body.split(/\r\n|\r|\n/);
  const separator = rows[0].includes("\t") ? "\t" : ",";
  const header = splitRow(rows[0], separator).map((cell) => cell.toLowerCase());
  const find = (names: string[]) => names.map((name) => header.indexOf(name)).find((i) => i >= 0) ?? -1;
  const title = find(COLUMNS.title);
  const artist = find(COLUMNS.artist);
  const isrc = find(COLUMNS.isrc);
  if (title < 0 || artist < 0) return null;

  return rows.slice(1).flatMap((row) => {
    const cells = splitRow(row, separator);
    if (!cells[title] || !cells[artist]) return []; // blank rows and Serato's session row
    return [withIsrc({ title: cells[title], artist: cells[artist] }, cells[isrc])];
  });
}

function splitRow(row: string, separator: string): string[] {
  if (separator === "\t") return row.split("\t").map((cell) => cell.trim());
  const cells = row.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? [];
  return cells.map((cell) => cell.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim());
}

function parseM3u(body: string): SetLine[] {
  return body.split(/\r\n|\r|\n/).flatMap((row) => {
    const info = row.match(/^#EXTINF:[^,]*,(.*)$/i);
    return info ? [splitArtistTitle(info[1])] : [];
  });
}

function parseTraktor(body: string): Playlist[] {
  const byFile = new Map<string, SetLine>();
  for (const [, attributes, inner] of body.matchAll(/<ENTRY\b([^>]*)>([\s\S]*?)<\/ENTRY>/gi)) {
    const place = inner.match(/<LOCATION\b([^>]*)>/i)?.[1];
    if (!place) continue; // a playlist entry, which only points at the collection
    const file = attribute(place, "VOLUME") + attribute(place, "DIR") + attribute(place, "FILE");
    byFile.set(file, { title: attribute(attributes, "TITLE"), artist: attribute(attributes, "ARTIST") });
  }
  return playlistsOr(byFile, nodes(body, "PLAYLIST").map(({ name, inner }) => ({
    name,
    lines: [...inner.matchAll(/<PRIMARYKEY\b([^>]*)>/gi)].flatMap(([, key]) => byFile.get(attribute(key, "KEY")) ?? []),
  })));
}

function parseRekordboxXml(body: string): Playlist[] {
  const [collection] = body.split(/<PLAYLISTS\b/i);
  const songs = new Map<string, SetLine>();
  for (const [, attributes] of collection.matchAll(/<TRACK\b([^>]*)>/gi)) {
    const line = { title: attribute(attributes, "Name"), artist: attribute(attributes, "Artist") };
    songs.set(attribute(attributes, "TrackID"), line);
  }
  return playlistsOr(songs, nodes(body, "1").map(({ name, inner }) => ({
    name,
    lines: [...inner.matchAll(/<TRACK\b([^>]*)>/gi)].flatMap(([, track]) => songs.get(attribute(track, "Key")) ?? []),
  })));
}

/** Finds nodes of one type that have no nodes inside them. Playlists never do; folders do. */
function nodes(body: string, type: string): { name: string; inner: string }[] {
  const leaves = body.matchAll(/<NODE\b([^>]*)(?<!\/)>((?:(?!<NODE\b)[\s\S])*?)<\/NODE>/gi);
  return [...leaves]
    .filter(([, attributes]) => attribute(attributes, "TYPE") === type)
    .map(([, attributes, inner]) => ({ name: attribute(attributes, "NAME"), inner }));
}

/** A file with no playlists at all can only mean its whole collection. */
function playlistsOr(collection: Map<string, SetLine>, playlists: Playlist[]): Playlist[] {
  return playlists.length ? playlists : [{ name: "", lines: [...collection.values()] }];
}

function attribute(attributes: string, name: string): string {
  const value = attributes.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`, "i"))?.[1] ?? "";
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function parsePlain(body: string): SetLine[] {
  return body.split(/\r\n|\r|\n/).flatMap((row) => {
    const text = row
      .trim()
      .replace(/^\d{1,3}[.)]\s+/, "") // "12. "
      .replace(/^\[?\(?\d{1,2}:\d{2}(:\d{2})?\)?\]?\s*[-–—]?\s*/, ""); // "[01:12:30] "
    if (!text) return [];
    const isrc = normalizeIsrc(text);
    if (isrc) return [{ artist: "", title: isrc, isrc }];
    return [splitArtistTitle(text)];
  });
}

/** "Artist - Title [Label]" → parts. The label is dropped because it confuses search. */
function splitArtistTitle(text: string): SetLine {
  const clean = text.replace(/\s*\[[^\]]*\]\s*$/, "").trim();
  const parts = clean.split(/\s+[-–—]\s+/);
  if (parts.length < 2) return { artist: "", title: clean };
  return { artist: parts[0].trim(), title: parts.slice(1).join(" - ").trim() };
}

function withIsrc(line: SetLine, raw: string | undefined): SetLine {
  const isrc = raw ? normalizeIsrc(raw) : null;
  return isrc ? { ...line, isrc } : line;
}
