import { expect, test } from "vitest";
import { songAddress } from "../lib/chain.ts";

test("works out the same address the contract gives a song", () => {
  // Read from song_address on the testnet registry in deployments/testnet.json.
  expect(songAddress("GBCFB1700229")).toBe("CAHIXZXHGWPBMPHBPTO423UEPF667AM6UV3O3GBWNKJCC7BI56SNHAHY");
});
