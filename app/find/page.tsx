import type { Metadata } from "next";
import { Suspense } from "react";
import { RecentlyPaid } from "@/components/recently-paid.tsx";
import { SongSearch } from "@/components/song-search.tsx";

export const metadata: Metadata = { title: "Find a song" };

export default async function Find({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  return (
    <main>
      <div className="page">
        <h1>Find a song</h1>
        <p className="lead">See what is waiting for it, or for everything by one artist.</p>
        <SongSearch initial={typeof q === "string" ? q : ""} />
      </div>
      <Suspense>
        <RecentlyPaid />
      </Suspense>
    </main>
  );
}
