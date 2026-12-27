import type { Metadata } from "next";
import { SongSearch } from "@/components/song-search.tsx";

export const metadata: Metadata = { title: "Find a song" };

export default function Find() {
  return (
    <main className="page">
      <h1>Find a song</h1>
      <p className="lead">See what is waiting for it, and claim it if it's yours.</p>
      <SongSearch />
    </main>
  );
}
