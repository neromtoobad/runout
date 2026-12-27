import { StrKey } from "@stellar/stellar-sdk";
import { findArtistPages } from "@/lib/artist-pages.ts";
import { demoPage, isDemo } from "@/lib/demo.ts";
import { BadRequest, answer, appUrl } from "@/lib/http.ts";
import { pageShowsAddress } from "@/lib/page-check.ts";
import { findSong, requireIsrc } from "@/lib/songs.ts";
import { signPageCheck } from "@/lib/verifier.ts";

export const maxDuration = 60;

type Body = { isrc?: string; payee?: string; url?: string };

/** Reads the artist's page and, if it shows the payee's address, signs that fact. */
export async function POST(request: Request) {
  return answer(async () => {
    const body = (await request.json()) as Body;
    if (!process.env.VERIFIER_SECRET) return askHostedVerifier(body);

    const isrc = requireIsrc(body.isrc ?? "");
    const payee = body.payee ?? "";
    if (!StrKey.isValidEd25519PublicKey(payee)) throw new BadRequest("That is not a Stellar address.");

    const page = isDemo(isrc) ? demoPage(isrc, payee, appUrl()) : await findListedPage(isrc, body.url ?? "");
    if (!(await pageShowsAddress(page, payee, isDemo(isrc) ? appUrl() : undefined))) {
      throw new BadRequest("We read the page, but your address is not there yet. It can take a few minutes to update.");
    }
    return signPageCheck(payee, isrc, page.url);
  });
}

/** Never trust a link from the request: it must be one MusicBrainz lists for this artist. */
async function findListedPage(isrc: string, url: string) {
  const pages = await findArtistPages(isrc, (await findSong(isrc)) ?? undefined);
  const page = pages.find((candidate) => candidate.url === url);
  if (!page) throw new BadRequest("That page is not listed for this song's artist.");
  return page;
}

async function askHostedVerifier(body: Body) {
  const base = (process.env.VERIFIER_URL || "https://runout.nerom.site").replace(/\/$/, "");
  const response = await fetch(`${base}/api/check-page`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(58_000),
  });
  const result = (await response.json()) as { error?: string };
  if (!response.ok) throw new BadRequest(result.error ?? "The verifier did not answer.");
  return result;
}
