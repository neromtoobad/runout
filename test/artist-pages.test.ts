import { describe, expect, it } from "vitest";
import { type Recording, mainArtist } from "../lib/artist-pages.ts";

const by = (...ids: string[]): Recording => ({
  "artist-credit": ids.map((id) => ({ artist: { id, name: id } })),
});

describe("mainArtist", () => {
  it("is the first artist credited, never a guest", () => {
    expect(mainArtist([by("Black Coffee", "Cassie")])?.name).toBe("Black Coffee");
  });
  it("accepts several recordings by the same artist", () => {
    expect(mainArtist([by("Bicep"), by("Bicep", "Guest")])?.name).toBe("Bicep");
  });
  it("is nobody when the code is listed under different artists, or not at all", () => {
    expect(mainArtist([by("Bicep"), by("Someone else")])).toBeNull();
    expect(mainArtist([])).toBeNull();
  });
});
