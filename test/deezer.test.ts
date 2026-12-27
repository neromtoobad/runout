import { describe, expect, it } from "vitest";
import { SURE, similarity } from "../lib/deezer.ts";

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
