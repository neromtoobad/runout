import { describe, expect, test } from "vitest";
import { explain, fromUnits, splitEvenly, toUnits } from "../lib/chain.ts";
import { Errors } from "../lib/registry-client.ts";

describe("explain", () => {
  test("every contract error has its own sentence", () => {
    const sentences = Object.keys(Errors).map((code) => explain(`HostError: Error(Contract, #${code})`));
    expect(new Set(sentences).size).toBe(Object.keys(Errors).length);
    expect(sentences).not.toContain(explain("something else"));
  });

  test("a low balance is not mistaken for one of our own errors", () => {
    expect(explain("HostError: Error(Contract, #10)")).toMatch(/not enough USDC/);
  });

  test("never returns an empty message", () => {
    expect(explain("")).not.toBe("");
  });
});

test("amounts survive a round trip", () => {
  expect(toUnits(0.5)).toBe(5_000_000n);
  expect(fromUnits(toUnits(12.34))).toBe(12.34);
});

test("shares add up to exactly the total", () => {
  for (const [total, parts] of [[20, 3], [10, 3], [20, 40], [0.0000005, 3]]) {
    const shares = splitEvenly(toUnits(total), parts);
    expect(shares.reduce((sum, share) => sum + share, 0n)).toBe(toUnits(total));
    expect(shares).toHaveLength(parts);
  }
});
