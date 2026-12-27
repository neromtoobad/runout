/**
 * Does an artist's page show this Stellar address?
 *
 * Only parts the artist writes are read. Fan comments are ignored, because
 * anyone could post an address there.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { ArtistPage, PageKind } from "./artist-pages.ts";

const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 4;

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
  const compact = (text: string) => text.replace(/<[^>]*>/g, "").replace(/\s+/g, "");
  if (kind === "bandcamp") {
    return compact(html.match(/<p id="bio-text">([\s\S]*?)<\/p>/)?.[1] ?? "");
  }
  if (kind === "soundcloud") {
    const data = html.match(/window\.__sc_hydration = (\[[\s\S]*?\]);<\/script>/)?.[1];
    if (!data) return "";
    const parts = JSON.parse(data) as { hydratable: string; data: { description?: string | null } }[];
    return compact(parts.find((part) => part.hydratable === "user")?.data.description ?? "");
  }
  // Websites can have comments too, so only a meta tag in the page's own head counts.
  const head = html.split(/<body[\s>]/i)[0];
  const tags = head.match(/<meta\b[^>]*>/gi) ?? [];
  return tags
    .filter((tag) => /\bname=["']stellar-address["']/i.test(tag))
    .map((tag) => tag.match(/\bcontent=["']([^"']*)["']/i)?.[1].trim() ?? "")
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
    if (next.origin !== trustedOrigin) await assertPublic(next);
    const response = await fetch(next, { redirect: "manual", signal: AbortSignal.timeout(8000) });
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

/** Page links come from outside, so never let one reach a private network. */
async function assertPublic(url: URL): Promise<void> {
  if (!/^https?:$/.test(url.protocol) || (url.port && !["80", "443"].includes(url.port))) {
    throw new Error("Only normal web pages can be checked.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((entry) => entry.address);
  if (!addresses.length || addresses.some(isPrivate)) throw new Error("That page is not on the public web.");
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
