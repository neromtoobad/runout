import type { Metadata } from "next";
import { StrKey } from "@stellar/stellar-sdk";
import { demoTrack, isDemo } from "@/lib/demo.ts";

type Props = { params: Promise<{ isrc: string }>; searchParams: Promise<{ address?: string }> };

const valid = (address?: string) => (address && StrKey.isValidEd25519PublicKey(address) ? address : null);

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const address = valid((await searchParams).address);
  return {
    title: "Demo Artist",
    robots: { index: false },
    other: address ? { "stellar-address": address } : {},
  };
}

/** Stands in for a real artist's website so anyone can try a claim. */
export default async function DemoArtist({ params, searchParams }: Props) {
  const { isrc } = await params;
  const address = valid((await searchParams).address);
  return (
    <main className="demo-artist">
      <p className="notice">This is a made-up artist, for trying Runout.</p>
      <h1>Demo Artist</h1>
      <p>{isDemo(isrc) ? demoTrack(isrc).title : "Demo song"}</p>
      <p>{address ? `Stellar address on this page: ${address}` : "No Stellar address on this page yet."}</p>
    </main>
  );
}
