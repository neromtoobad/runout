"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { messageOf } from "@/lib/api-client.ts";
import { ensureUsdc, paySet, toUnits } from "@/lib/chain.ts";
import { newDemoIsrc } from "@/lib/demo.ts";
import { useWallet } from "./wallet.tsx";

const AMOUNT = 5;

/** Pays a fresh made-up song so the visitor has something to claim. */
export function DemoSong() {
  const router = useRouter();
  const { signer, choose } = useWallet();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function make() {
    if (!signer) return choose();
    setBusy(true);
    setProblem("");
    try {
      const isrc = newDemoIsrc();
      await ensureUsdc(signer, AMOUNT);
      await paySet(signer, "Demo song", [{ isrc, amount: toUnits(AMOUNT) }]);
      router.push(`/song/${isrc}`);
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <button className="button dark" disabled={busy} onClick={make}>
        {busy ? "Paying the demo song…" : signer ? `Pay a demo song ${AMOUNT} test USDC` : "Connect wallet to try it"}
      </button>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </div>
  );
}
