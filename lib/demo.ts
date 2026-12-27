/**
 * Demo songs let anyone try the whole claim flow without being a real artist.
 * Their codes start with ZZRUN. No real ISRC does: ZZ is not a country.
 */
import type { ArtistPage } from "./artist-pages.ts";
import type { Track } from "./deezer.ts";

const PREFIX = "ZZRUN26";

export const isDemo = (isrc: string) => isrc.startsWith(PREFIX);

export function newDemoIsrc(): string {
  return PREFIX + String(crypto.getRandomValues(new Uint32Array(1))[0] % 100_000).padStart(5, "0");
}

export function demoTrack(isrc: string): Track {
  return { isrc, title: `Demo song ${isrc.slice(-5)}`, artist: "Demo Artist", artistId: null, cover: null };
}

/** The demo artist's page puts whichever address you give it in its head. */
export function demoPage(isrc: string, address: string, appUrl: string): ArtistPage {
  return { kind: "demo", url: `${appUrl}/demo-artist/${isrc}?address=${address}`, artist: "Demo Artist" };
}
