/**
 * Reads the set files DJ software exports and returns the songs in order.
 *
 * Supported: Rekordbox playlist or history (.txt, .xml), Serato history (.csv),
 * Traktor (.nml), M3U playlists, and plain "Artist - Title" lists.
 */
export type SetLine = { artist: string; title: string; isrc?: string };

import { normalizeIsrc } from "./isrc.ts";

/** Rekordbox writes UTF-16 text files; everything else is UTF-8. */
export function decodeSetFile(bytes: Uint8Array): string {
  const [a, b] = bytes;
  if (a === 0xff && b === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (a === 0xfe && b === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
}

export function parseSet(text: string): SetLine[] {
  const body = text.replace(/^\uFEFF/, "").trim();
  if (!body) return [];
  let lines: SetLine[];
  if (/<NML[\s>]/i.test(body)) lines = parseTraktor(body);
  else if (/<DJ_PLAYLISTS[\s>]/i.test(body)) lines = parseRekordboxXml(body);
  else if (/^#EXTM3U|^#EXTINF/im.test(body)) lines = parseM3u(body);
  else lines = parseTable(body) ?? parsePlain(body);
  return lines.filter((line) => line.title);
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

function parseTraktor(body: string): SetLine[] {
  const entries = [...body.matchAll(/<ENTRY\b([^>]*)>([\s\S]*?)<\/ENTRY>/gi)];
  const byFile = new Map<string, SetLine>();
  const collection: SetLine[] = [];
  const played: string[] = [];
  for (const [, attributes, inner] of entries) {
    const key = inner.match(/<PRIMARYKEY\b([^>]*)>/i);
    if (key) {
      played.push(attribute(key[1], "KEY"));
      continue;
    }
    const line = { title: attribute(attributes, "TITLE"), artist: attribute(attributes, "ARTIST") };
    collection.push(line);
    const place = inner.match(/<LOCATION\b([^>]*)>/i)?.[1] ?? "";
    byFile.set(attribute(place, "VOLUME") + attribute(place, "DIR") + attribute(place, "FILE"), line);
  }
  // The playlist part of the file holds the played order and points at the collection.
  const inOrder = played.flatMap((key) => byFile.get(key) ?? []);
  return inOrder.length ? inOrder : collection;
}

function parseRekordboxXml(body: string): SetLine[] {
  return [...body.matchAll(/<TRACK\b([^>]*)>/gi)]
    .map(([, attributes]) => ({ title: attribute(attributes, "Name"), artist: attribute(attributes, "Artist") }))
    .filter((line) => line.title);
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
