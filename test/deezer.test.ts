import { afterEach, describe, expect, it, vi } from "vitest";
import { SURE, artistById, similarity, songsBy } from "../lib/deezer.ts";

const score = (asked: string, title: string, listed: string) =>
  similarity({ artist: asked, title }, { title, artist: { name: listed } });

describe("similarity", () => {
  it("is sure when one of several artists is the listed one", () => {
    for (const asked of ["Bicep, Clara La San", "Bicep & Hammer", "Someone feat. Bicep", "Hammer x Bicep"]) {
      expect(score(asked, "Glue", "Bicep")).toBeGreaterThanOrEqual(SURE);
    }
  });
  it("is not sure when a longer name only starts with the listed one", () => {
    expect(score("Prince Paul", "Kiss", "Prince")).toBeLessThan(SURE);
    expect(score("Justice Smith", "Genesis", "Justice")).toBeLessThan(SURE);
    expect(score("Fisher Price", "Losing It", "FISHER")).toBeLessThan(SURE);
  });
});

describe("songsBy", () => {
  const BICEP = { id: 1, name: "Bicep" };
  const song = (isrc: string, artist = BICEP) => ({ id: 0, title: isrc, isrc, artist });
  const answers: { [path: string]: unknown } = {
    "/artist/1/albums": {
      data: [
        { id: 20, release_date: "2017-01-01", cover_big: "first.jpg" },
        { id: 21, release_date: "2021-01-01", cover_big: "later.jpg" },
        { id: 22, release_date: "2999-01-01", cover_big: "unreleased.jpg" },
      ],
    },
    "/album/20/tracks": { data: [song("GBCFB1700229")] },
    "/album/21/tracks": { data: [song("GBCFB1700229"), song("GBCFB2100001"), song("GBCFB2100002", { id: 2, name: "Host" })] },
    "/album/22/tracks": { data: [song("GBCFB9900001")] },
  };
  const reply = (body: unknown) => new Response(JSON.stringify(body));

  afterEach(() => vi.unstubAllGlobals());

  it("lists each released song once, with its first cover, and leaves out guest spots", async () => {
    vi.stubGlobal("fetch", async (url: string) => reply(answers[new URL(url).pathname]));
    const { tracks, releases } = await songsBy(1);
    expect(releases).toBe(2);
    expect(tracks.map(({ isrc, cover }) => [isrc, cover]).sort()).toEqual([
      ["GBCFB1700229", "first.jpg"],
      ["GBCFB2100001", "later.jpg"],
    ]);
  });

  it("asks again at a new address when the catalogue is busy", async () => {
    vi.useFakeTimers();
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return reply(url.includes("attempt=") ? { id: 1, name: "Bicep" } : { error: { code: 4, message: "Quota limit exceeded" } });
    });
    const answer = artistById(1);
    await vi.runAllTimersAsync();
    expect((await answer)?.name).toBe("Bicep");
    expect(new Set(asked).size).toBe(2);
    vi.useRealTimers();
  });

  it("does not wait when the busy answer came from the cache", async () => {
    const old = { headers: { date: new Date(Date.now() - 60_000).toUTCString() } };
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("attempt=") ? reply({ id: 1, name: "Bicep" }) : new Response(JSON.stringify({ error: { code: 4 } }), old),
    );
    const start = Date.now();
    await artistById(1);
    expect(Date.now() - start).toBeLessThan(500);
  });
});
