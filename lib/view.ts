/** Reads a song or set from the chain and adds its name and cover. */
import { registry, fromUnits, usdcAt } from "./chain.ts";
import type { Track } from "./deezer.ts";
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

export async function loadSet(id: number): Promise<SetView | null> {
  const set = (await registry().set({ id })).result;
  if (!set) return null;
  const songs = await Promise.all(
    set.lines.map(async (line) => ({ isrc: line.isrc, amount: fromUnits(line.amount), track: await nameOf(line.isrc) })),
  );
  return { id, title: set.title, payer: set.payer, total: fromUnits(set.total), paidAt: Number(set.paid_at), songs };
}

export async function loadRecentSets(limit: number): Promise<SetView[]> {
  const count = (await registry().set_count()).result;
  const ids = Array.from({ length: Math.min(limit, count) }, (_, i) => count - i);
  return (await Promise.all(ids.map(loadSet))).filter((set) => set !== null);
}
