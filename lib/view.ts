/** Reads a song or set from the chain and adds its name and cover. */
import { cache } from "react";
import { findPaidSongs, fromUnits, registry, usdcAt } from "./chain.ts";
import { type Artist, type Track, artistById, songsBy } from "./deezer.ts";
import { isDemo } from "./demo.ts";
import { findSong } from "./songs.ts";

export type SongView = {
  isrc: string;
  track: Track | null;
  address: string;
  /** USDC sitting at the song's address right now. */
  waiting: number;
  owner: string | null;
  claim: { payee: string; proof: string; readyAt: number } | null;
  sets: number[];
  /** Server time in seconds, so the first timer drawn matches on both sides. */
  loadedAt: number;
};

export type SetView = {
  id: number;
  title: string;
  payer: string;
  total: number;
  paidAt: number;
  songs: { isrc: string; amount: number; track: Track | null }[];
};

export type ArtistView = Artist & {
  waiting: number;
  /** Paid songs, the fullest first. */
  paid: { track: Track; waiting: number; owner: string | null }[];
  unpaid: Track[];
  releases: { read: number; total: number };
};

/** A missing name should never hide someone's money, so lookups fail quietly. */
const nameOf = (isrc: string) => findSong(isrc).catch(() => null);

export async function loadSong(isrc: string): Promise<SongView> {
  const chain = registry();
  const [track, address, song, claim] = await Promise.all([
    nameOf(isrc),
    chain.song_address({ isrc }).then((tx) => tx.result.unwrap()),
    chain.song({ isrc }).then((tx) => tx.result),
    chain.open_claim({ isrc }).then((tx) => tx.result),
  ]);
  return {
    isrc,
    track,
    address,
    waiting: fromUnits(await usdcAt(address)),
    owner: song.owner ?? null,
    claim: claim ? { payee: claim.payee, proof: claim.proof, readyAt: Number(claim.ready_at) } : null,
    sets: [...song.sets].reverse(),
    loadedAt: Math.floor(Date.now() / 1000),
  };
}

/** Everything paid to one artist. Kept for the request, because a page and its title both ask. */
export const findArtist = cache(async (id: string) => (/^[1-9]\d{0,11}$/.test(id) ? loadArtist(Number(id)) : null));

/** Song addresses are worked out here, so the network is only asked for balances. */
async function loadArtist(id: number): Promise<ArtistView | null> {
  const [artist, { tracks, releases, total }] = await Promise.all([artistById(id), songsBy(id)]);
  if (!artist) return null;
  const byCode = new Map(tracks.map((track) => [track.isrc, track]));
  const paid = (await findPaidSongs([...byCode.keys()]))
    .map(({ isrc, waiting, owner }) => ({ track: byCode.get(isrc)!, waiting: fromUnits(waiting), owner }))
    .sort((a, b) => b.waiting - a.waiting);
  const paidCodes = new Set(paid.map(({ track }) => track.isrc));
  return {
    ...artist,
    waiting: paid.reduce((sum, song) => sum + song.waiting, 0),
    paid,
    unpaid: tracks.filter((track) => !paidCodes.has(track.isrc)),
    releases: { read: releases, total },
  };
}

/** Reads a set. Names are looked up only for the first `named` songs, to go easy on Deezer. */
export async function loadSet(id: number, named = Infinity): Promise<SetView | null> {
  const set = await readSet(id);
  return set && addNames(set, named);
}

/** The same, from a page address that may not hold a real set number. */
export async function findSet(id: string, named?: number): Promise<SetView | null> {
  return /^[1-9]\d{0,8}$/.test(id) ? loadSet(Number(id), named) : null;
}

async function readSet(id: number): Promise<SetView | null> {
  const set = (await registry().set({ id })).result;
  if (!set) return null;
  const songs = set.lines.map((line) => ({ isrc: line.isrc, amount: fromUnits(line.amount), track: null }));
  return { id, title: set.title, payer: set.payer, total: fromUnits(set.total), paidAt: Number(set.paid_at), songs };
}

async function addNames(set: SetView, named: number): Promise<SetView> {
  const songs = await Promise.all(
    set.songs.map(async (song, index) => (index < named ? { ...song, track: await nameOf(song.isrc) } : song)),
  );
  return { ...set, songs };
}

const PAGE = 24;
const MAX_PAGES = 10;

/** Newest first. Sets made only of demo songs are skipped, so this looks further back until it has enough. */
export async function loadRecentSets(limit: number, named: number): Promise<SetView[]> {
  const count = (await registry().set_count()).result;
  const found: SetView[] = [];
  for (let page = 0; page < MAX_PAGES && found.length < limit && page * PAGE < count; page++) {
    const newest = count - page * PAGE;
    const ids = Array.from({ length: Math.min(PAGE, newest) }, (_, i) => newest - i);
    const sets = (await Promise.all(ids.map(readSet))).filter((set) => set !== null);
    found.push(...sets.filter((set) => !set.songs.every((song) => isDemo(song.isrc))));
  }
  return Promise.all(found.slice(0, limit).map((set) => addNames(set, named)));
}
