import { describe, expect, it } from "vitest";
import { formatIsrc, normalizeIsrc } from "../lib/isrc.ts";
import { decodeSetFile, parseSet } from "../lib/parse-set.ts";

const TWO = [
  { artist: "Bicep", title: "Glue" },
  { artist: "Four Tet", title: "Baby" },
];

describe("parseSet", () => {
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
    const nml = `<NML VERSION="19"><COLLECTION>${entry("Baby", "Four Tet", "b.mp3")}${entry("Glue", "Bicep", "a.mp3")}</COLLECTION><PLAYLISTS>${play("a.mp3")}${play("b.mp3")}</PLAYLISTS></NML>`;
    expect(parseSet(nml)).toEqual(TWO);
  });

  it("reads Rekordbox XML and decodes entities", () => {
    const xml = '<DJ_PLAYLISTS><COLLECTION><TRACK TrackID="1" Name="Rock &amp; Roll" Artist="A"/></COLLECTION><PLAYLISTS><TRACK Key="1"/></PLAYLISTS></DJ_PLAYLISTS>';
    expect(parseSet(xml)).toEqual([{ artist: "A", title: "Rock & Roll" }]);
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
