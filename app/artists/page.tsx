import type { Metadata } from "next";
import { ArtistSearch } from "@/components/artist-search.tsx";
import { BioCard } from "@/components/bio-card.tsx";
import { DemoSong } from "@/components/demo-song.tsx";
import { Record } from "@/components/record.tsx";
import { deployment } from "@/lib/chain.ts";
import { plural } from "@/lib/format.ts";

export const metadata: Metadata = { title: "For artists" };

export default function Artists() {
  return (
    <main>
      <section className="hero artists">
        <div className="hero-text">
          <h1>Your songs may already have money waiting.</h1>
          <p>You don't need to sign up first. Find your songs, prove they're yours, get paid.</p>
          <ArtistSearch label="Search for your artist name or a song" />
        </div>
        <BioCard />
      </section>

      <section className="page claim-steps">
        <h2>How a claim works</h2>
        <ol>
          <li>
            <strong>Show your address on a page you control</strong>
            <p>Your website, or your Bandcamp or SoundCloud bio. We only read the parts you write, never fan comments.</p>
          </li>
          <li>
            <strong>We check the page</strong>
            <p>
              We find your pages through MusicBrainz, a public music database, and sign what we saw. Only the main artist
              on a song can claim it, not a featured guest.
            </p>
          </li>
          <li>
            <strong>A waiting period runs</strong>
            <p>
              It is {plural(Math.round(deployment.waitSecs / 60), "minute")} on this test version and should be days with
              real money. If a claim looks wrong, DJs can take their payment back during it.
            </p>
          </li>
          <li>
            <strong>The money is paid out</strong>
            <p>
              Later payments are yours to collect whenever you like. If someone else got there first, a newer check of
              your page replaces their claim.
            </p>
          </li>
        </ol>
      </section>

      <section className="hero try">
        <div className="hero-text">
          <h2>Try it without being an artist</h2>
          <p>We'll make up a song, pay it with test money from your wallet, and let you claim it as a demo artist.</p>
          <DemoSong />
        </div>
        <div className="hero-record"><Record isrc="ZZRUN2600001" /></div>
      </section>
    </main>
  );
}
