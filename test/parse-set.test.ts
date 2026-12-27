import { describe, expect, it } from "vitest";
import { formatIsrc, normalizeIsrc } from "../lib/isrc.ts";
import { decodeSetFile, parsePlaylists } from "../lib/parse-set.ts";

const TWO = [
  { artist: "Bicep", title: "Glue" },
  { artist: "Four Tet", title: "Baby" },
];

/** The songs of a file that holds a single set. */
function parseSet(text: string) {
  const playlists = parsePlaylists(text);
  expect(playlists.length).toBeLessThan(2);
  return playlists[0]?.lines ?? [];
}

describe("parsePlaylists", () => {
  it("reads a Rekordbox text export, which is UTF-16", () => {
    const text = "#\tArtwork\tTrack Title\tArtist\tBPM\r\n1\t\tGlue\tBicep\t130.00\r\n2\t\tBaby\tFour Tet\t128.00\r\n";
    const bytes = new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]));
    expect(parseSet(decodeSetFile(bytes))).toEqual(TWO);
  });

  it("reads a Serato history export and skips its session row", () => {
    const text = 'name,artist,start time\n12/20/2026,,"9:00 PM"\nGlue,Bicep,"9:01 PM"\n"Baby","Four Tet","9:06 PM"\n';
    expect(parseSet(text)).toEqual(TWO);
  });

  it("keeps commas and quotes inside quoted cells", () => {
    expect(parseSet('name,artist\n"One, ""Two""",Someone')).toEqual([{ artist: "Someone", title: 'One, "Two"' }]);
  });

  it("reads Traktor files in played order, not collection order", () => {
    const entry = (title: string, artist: string, file: string) =>
      `<ENTRY TITLE="${title}" ARTIST="${artist}"><LOCATION DIR="/:m/:" FILE="${file}" VOLUME="Mac"></LOCATION></ENTRY>`;
    const play = (file: string) => `<ENTRY><PRIMARYKEY TYPE="TRACK" KEY="Mac/:m/:${file}"></PRIMARYKEY></ENTRY>`;
    const nml = `<NML VERSION="19"><COLLECTION>${entry("Baby", "Four Tet", "b.mp3")}${entry("Glue", "Bicep", "a.mp3")}</COLLECTION><PLAYLISTS><NODE TYPE="FOLDER" NAME="$ROOT"><SUBNODES COUNT="1"><NODE TYPE="PLAYLIST" NAME="HISTORY"><PLAYLIST ENTRIES="2">${play("a.mp3")}${play("b.mp3")}</PLAYLIST></NODE></SUBNODES></NODE></PLAYLISTS></NML>`;
    expect(parseSet(nml)).toEqual(TWO);
  });

  describe("Rekordbox XML", () => {
    const library = (playlists: string) =>
      `<DJ_PLAYLISTS><COLLECTION Entries="3"><TRACK TrackID="1" Name="Never played" Artist="A"/><TRACK TrackID="2" Name="Rock &amp; Roll" Artist="B"><TEMPO Bpm="130"/></TRACK><TRACK TrackID="3" Name="Third" Artist="C"/></COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT" Count="2">${playlists}</NODE></PLAYLISTS></DJ_PLAYLISTS>`;
    const friday = '<NODE Name="Friday" Type="1" KeyType="0" Entries="2"><TRACK Key="3"/><TRACK Key="2"/></NODE>';
    const played = [{ artist: "C", title: "Third" }, { artist: "B", title: "Rock & Roll" }];

    it("returns only the songs in the playlist, in order", () => {
      expect(parsePlaylists(library(friday))).toEqual([{ name: "Friday", lines: played }]);
    });
    it("keeps playlists apart and skips empty ones", () => {
      const more = '<NODE Name="Empty" Type="1" Entries="0"/><NODE Name="Later" Type="1"><TRACK Key="1"/></NODE>';
      expect(parsePlaylists(library(friday + more)).map(({ name }) => name)).toEqual(["Friday", "Later"]);
    });
  });

  it("reads M3U playlists", () => {
    expect(parseSet("#EXTM3U\n#EXTINF:269,Bicep - Glue\n/a.mp3\n#EXTINF:264,Four Tet - Baby\n/b.mp3")).toEqual(TWO);
  });

  it("reads pasted tracklists with numbers, times and labels", () => {
    expect(parseSet("1. [00:00] Bicep - Glue [Ninja Tune]\n\n02:10:05 Four Tet – Baby")).toEqual(TWO);
  });

  it("keeps extra dashes in the title and accepts bare ISRCs", () => {
    expect(parseSet("A - B - C")).toEqual([{ artist: "A", title: "B - C" }]);
    expect(parseSet("gb-cfb-17-00229")).toEqual([{ artist: "", title: "GBCFB1700229", isrc: "GBCFB1700229" }]);
  });

  it("returns nothing for an empty file", () => expect(parseSet(" \n ")).toEqual([]));
});

describe("isrc", () => {
  it("normalizes and formats", () => {
    expect(normalizeIsrc("gb-cfb-17-00229")).toBe("GBCFB1700229");
    expect(formatIsrc("GBCFB1700229")).toBe("GB-CFB-17-00229");
  });
  it("rejects anything else", () => {
    for (const bad of ["", "GBCFB170022", "1BCFB1700229", "GBCFB17O0229"]) expect(normalizeIsrc(bad)).toBeNull();
  });
});
