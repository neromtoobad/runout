/** Reads a song or set from the chain and adds its name and cover. */
import { registry, fromUnits, usdcAt } from "./chain.ts";
import type { Track } from "./deezer.ts";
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

/** Reads a set. Names are looked up only for the first `named` songs, to go easy on Deezer. */
export async function loadSet(id: number, named = Infinity): Promise<SetView | null> {
  const set = await readSet(id);
  return set && addNames(set, named);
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
