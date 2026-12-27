import { describe, expect, it } from "vitest";
import { artistText, isPrivate, pageShowsAddress } from "../lib/page-check.ts";

const ADDRESS = "G".padEnd(56, "A");

describe("artistText", () => {
  it("reads a Bandcamp bio even when Bandcamp splits it", () => {
    const html = `<p id="bio-text">Pay ${ADDRESS.slice(0, 20)}\n <span class="peekaboo-text">${ADDRESS.slice(20)}</span></p>`;
    expect(artistText("bandcamp", html)).toContain(ADDRESS);
  });
  it("ignores an address in a Bandcamp fan comment", () => {
    const html = `<p id="bio-text">Hello</p><div class="review">${ADDRESS}</div>`;
    expect(artistText("bandcamp", html)).not.toContain(ADDRESS);
  });
  it("reads only the profile text on SoundCloud", () => {
    const page = (user: string, comment: string) =>
      `<script>window.__sc_hydration = ${JSON.stringify([
        { hydratable: "anonymousId", data: "x" },
        { hydratable: "comment", data: { description: comment } },
        { hydratable: "user", data: { description: user } },
      ])};</script>`;
    expect(artistText("soundcloud", page(`me ${ADDRESS}`, ""))).toContain(ADDRESS);
    expect(artistText("soundcloud", page("me", ADDRESS))).not.toContain(ADDRESS);
  });
  it("reads only the meta tag in a website's head", () => {
    const tag = `<meta name="stellar-address" content="${ADDRESS}">`;
    expect(artistText("website", `<head>${tag}</head><body></body>`)).toContain(ADDRESS);
    expect(artistText("website", `<head></head><body><p>${ADDRESS}</p>${tag}</body>`)).not.toContain(ADDRESS);
  });
  it("ignores an address hidden inside another tag or a comment", () => {
    const hidden = `<meta property="og:description" content="x name='stellar-address' content='${ADDRESS}'">`;
    expect(artistText("website", `<head>${hidden}</head>`)).toBe("");
    expect(artistText("website", `<head><!-- <meta name="stellar-address" content="${ADDRESS}"> --></head>`)).toBe("");
  });
  it("reads a meta tag written without quotes", () => {
    expect(artistText("website", `<head><meta name=stellar-address content=${ADDRESS}></head>`)).toBe(ADDRESS);
  });
});

describe("isPrivate", () => {
  it("blocks private networks", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.20.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1"])
      expect(isPrivate(ip), ip).toBe(true);
  });
  it("allows public ones", () => {
    for (const ip of ["104.16.1.1", "8.8.8.8", "2606:4700::1111"]) expect(isPrivate(ip), ip).toBe(false);
  });
});

it("never connects to a private network", async () => {
  // localhost is a name, so this is refused during the lookup; the other two before it.
  for (const url of ["http://localhost/", "http://127.0.0.1/", "http://[::1]/"]) {
    const work = pageShowsAddress({ kind: "bandcamp", url, artist: "x" }, ADDRESS);
    const error = await work.then(() => null, (failure: Error) => failure);
    expect(`${error?.message} ${(error?.cause as Error | undefined)?.message}`).toContain("not on the public web");
  }
});
