"use client";

import { Keypair } from "@stellar/stellar-sdk";
import varial from "@stellar/varial-sdk";
import { type ReactNode, createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { messageOf } from "@/lib/api-client.ts";
import { PASSPHRASE, type Signer, keypairSigner } from "@/lib/chain.ts";
import { shortAddress } from "@/lib/format.ts";

type Kind = "test" | "varial";
type Wallet = { signer: Signer | null; kind: Kind | null; choose: () => void };

const KIND = "runout:wallet";
const TEST_KEY = "runout:test-wallet";
const Context = createContext<Wallet>({ signer: null, kind: null, choose: () => {} });

export const useWallet = () => useContext(Context);

/** A throwaway wallet kept in this browser. It only ever holds test money. */
function testSigner(): Signer {
  const saved = localStorage.getItem(TEST_KEY);
  const keypair = saved ? Keypair.fromSecret(saved) : Keypair.random();
  if (!saved) localStorage.setItem(TEST_KEY, keypair.secret());
  return keypairSigner(keypair);
}

async function varialSigner(): Promise<Signer> {
  const { isConnected } = await varial.isConnected();
  if (!isConnected) throw new Error("Varial is not installed in this browser. You can use a test wallet instead.");
  const { address, error } = await varial.requestAccess();
  if (error) throw new Error(error.message);
  const { networkPassphrase } = await varial.getNetwork();
  if (networkPassphrase !== PASSPHRASE) throw new Error("Switch Varial to Testnet, then connect again.");
  return {
    address,
    sign: async (xdr) => {
      const signed = await varial.signTransaction(xdr, { networkPassphrase: PASSPHRASE, address });
      if (signed.error) throw new Error(signed.error.message);
      return signed.signedTxXdr;
    },
  };
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [signer, setSigner] = useState<Signer | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [problem, setProblem] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  async function connect(next: Kind) {
    setProblem("");
    try {
      setSigner(next === "test" ? testSigner() : await varialSigner());
      setKind(next);
      localStorage.setItem(KIND, next);
      dialog.current?.close();
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  function disconnect() {
    localStorage.removeItem(KIND);
    setSigner(null);
    setKind(null);
    dialog.current?.close();
  }

  useEffect(() => {
    if (localStorage.getItem(KIND) === "test") void connect("test");
  }, []);

  const wallet = useMemo(() => ({ signer, kind, choose: () => dialog.current?.showModal() }), [signer, kind]);

  return (
    <Context.Provider value={wallet}>
      {children}
      <dialog ref={dialog} className="dialog" aria-labelledby="wallet-title">
        <h2 id="wallet-title">{signer ? "Your wallet" : "Connect a wallet"}</h2>
        {signer ? (
          <>
            <p className="code">{signer.address}</p>
            <button className="button outline" onClick={disconnect}>Disconnect</button>
          </>
        ) : (
          <div className="stack">
            <button className="choice" onClick={() => connect("test")}>
              <strong>Use a test wallet</strong>
              <span>Made in this browser and filled with free test money. Nothing to install.</span>
            </button>
            <button className="choice" onClick={() => connect("varial")}>
              <strong>Varial</strong>
              <span>The Stellar browser wallet, formerly Freighter. Set it to Testnet.</span>
            </button>
          </div>
        )}
        {problem && <p className="problem" role="alert">{problem}</p>}
        <form method="dialog"><button className="close" aria-label="Close">Close</button></form>
      </dialog>
    </Context.Provider>
  );
}

export function WalletButton() {
  const { signer, choose } = useWallet();
  return (
    <button className="button dark small" onClick={choose}>
      {signer ? shortAddress(signer.address) : "Connect wallet"}
    </button>
  );
}
