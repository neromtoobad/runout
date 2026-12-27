import type { Metadata } from "next";
import Link from "next/link";
import { DemoSong } from "@/components/demo-song.tsx";
import { deployment } from "@/lib/chain.ts";
import { plural } from "@/lib/format.ts";

export const metadata: Metadata = { title: "For artists" };

export default function Artists() {
  return (
    <main className="page">
      <h1>Your songs may already have money waiting.</h1>
      <p className="lead">You don't need to sign up first. Find your song, prove it's yours, get paid.</p>
      <Link className="button dark" href="/find">Find your song</Link>

      <section className="steps">
        <h2>How a claim works</h2>
        <ol>
          <li><strong>Show your address on a page you control.</strong> Your website, or your Bandcamp or SoundCloud bio. We only read the parts you write, never fan comments.</li>
          <li><strong>We check the page.</strong> We find your pages through MusicBrainz, a public music database, and sign what we saw. Only the main artist on a song can claim it, not a featured guest.</li>
          <li>
            <strong>A waiting period runs.</strong> It is {plural(Math.round(deployment.waitSecs / 60), "minute")} on this test version and
            should be days with real money. If a claim looks wrong, DJs can take their payment back during it.
          </li>
          <li><strong>The money is paid out.</strong> Later payments are yours to collect whenever you like. If someone else got there first, a newer check of your page replaces their claim.</li>
        </ol>
      </section>

      <section className="panel try">
        <h2>Try it without being an artist</h2>
        <p>We'll make up a song, pay it with test money from your wallet, and let you claim it as a demo artist.</p>
        <DemoSong />
      </section>
    </main>
  );
}
