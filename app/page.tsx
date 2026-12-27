import { Suspense } from "react";
import { ArtistSearch } from "@/components/artist-search.tsx";
import { HowItWorks } from "@/components/how-it-works.tsx";
import { RecentlyPaid } from "@/components/recently-paid.tsx";
import { SetBuilder } from "@/components/set-builder.tsx";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main>
      <SetBuilder />
      <Suspense>
        <RecentlyPaid />
      </Suspense>
      <Suspense>
        <HowItWorks />
      </Suspense>
      <section className="band">
        <h2>Make music? See if your songs have been paid.</h2>
        <ArtistSearch label="Search for your artist name or a song" />
      </section>
    </main>
  );
}
