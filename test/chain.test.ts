import { describe, expect, test } from "vitest";
import { explain, fromUnits, toUnits } from "../lib/chain.ts";
import { Errors } from "../lib/registry-client.ts";

describe("explain", () => {
  test("every contract error has its own sentence", () => {
    const sentences = Object.keys(Errors).map((code) => explain(`HostError: Error(Contract, #${code})`));
    expect(new Set(sentences).size).toBe(Object.keys(Errors).length);
    expect(sentences).not.toContain(explain("something else"));
  });

  test("never returns an empty message", () => {
    expect(explain("")).not.toBe("");
  });
});

test("amounts survive a round trip", () => {
  expect(toUnits(0.5)).toBe(5_000_000n);
  expect(fromUnits(toUnits(12.34))).toBe(12.34);
});
