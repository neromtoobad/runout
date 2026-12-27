/**
 * Does an artist's page show this Stellar address?
 *
 * Only parts the artist writes are read. Fan comments are ignored, because
 * anyone could post an address there.
 */
import { lookup } from "node:dns";
import { type LookupFunction, isIP } from "node:net";
import { load } from "cheerio";
import { Agent, type Response, fetch } from "undici";
import type { ArtistPage, PageKind } from "./artist-pages.ts";

const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 4;
const NOT_PUBLIC = "That page is not on the public web.";

export async function pageShowsAddress(page: ArtistPage, address: string, trustedOrigin?: string): Promise<boolean> {
  if (page.kind === "website") {
    const toml = new URL("/.well-known/stellar.toml", page.url).href;
    const listed = await read(toml, trustedOrigin).catch(() => "");
    if (tomlAccounts(listed).includes(address)) return true;
  }
  return artistText(page.kind, await read(page.url, trustedOrigin)).includes(address);
}

/** The text on a page that only the artist can edit, with spaces removed. */
export function artistText(kind: PageKind, html: string): string {
  const compact = (text: string) => text.replace(/\s+/g, "");
  if (kind === "bandcamp") return compact(load(html)("#bio-text").first().text());
  if (kind === "soundcloud") {
    const data = html.match(/window\.__sc_hydration = (\[[\s\S]*?\]);<\/script>/)?.[1];
    if (!data) return "";
    const parts = JSON.parse(data) as { hydratable: string; data: { description?: string | null } }[];
    return compact(parts.find((part) => part.hydratable === "user")?.data.description ?? "");
  }
  // Websites can have comments too, so only a meta tag in the page's own head counts.
  const $ = load(html);
  return $('head > meta[name="stellar-address"]')
    .map((_, tag) => $(tag).attr("content")?.trim())
    .get()
    .join(" ");
}

/** ACCOUNTS from a stellar.toml, the standard file for listing a site's Stellar addresses. */
function tomlAccounts(toml: string): string[] {
  const uncommented = toml.replace(/^\s*#.*$/gm, "");
  const list = uncommented.match(/^\s*ACCOUNTS\s*=\s*\[([\s\S]*?)\]/m)?.[1] ?? "";
  return [...list.matchAll(/["']([A-Z0-9]{56})["']/g)].map((match) => match[1]);
}

async function read(url: string, trustedOrigin?: string): Promise<string> {
  let next = new URL(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const trusted = next.origin === trustedOrigin;
    if (!trusted) assertNormalPage(next);
    const response = await fetch(next, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      dispatcher: trusted ? undefined : publicOnly,
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      next = new URL(location, next);
      continue;
    }
    if (!response.ok) throw new Error(`${next.hostname} answered ${response.status}.`);
    return readUpTo(response, MAX_BYTES);
  }
  throw new Error("That page redirects too many times.");
}

async function readUpTo(response: Response, limit: number): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > limit) break;
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Page links come from outside, so never let one reach a private network. The
 * check runs inside the connection's own lookup, so the address that was
 * checked is the address that is used.
 */
const publicLookup: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, "");
    if (!found.length || found.some((entry) => isPrivate(entry.address))) return done(new Error(NOT_PUBLIC), "");
    if (options.all) return done(null, found);
    done(null, found[0].address, found[0].family);
  });
};
const publicOnly = new Agent({ connect: { lookup: publicLookup } });

function assertNormalPage(url: URL): void {
  if (!/^https?:$/.test(url.protocol) || (url.port && !["80", "443"].includes(url.port))) {
    throw new Error("Only normal web pages can be checked.");
  }
  // A plain IP address in the link skips the lookup above.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivate(host)) throw new Error(NOT_PUBLIC);
}

export function isPrivate(ip: string): boolean {
  if (ip.includes(":")) {
    const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
    if (mapped) return isPrivate(mapped);
    return !/^[23]/.test(ip); // public IPv6 addresses all start with 2 or 3
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b < 128) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 198 && (b === 18 || b === 19))
  );
}
