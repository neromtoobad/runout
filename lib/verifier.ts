/** Signs "this page shows this address" so the registry can trust the check. */
import { Address, Keypair, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { PASSPHRASE, deployment, type SignedPageCheck } from "./chain.ts";

const TAG = "runout_claim_v1";
const VALID_SECS = 600;

/** Must match `claim_message` in contracts/registry/src/lib.rs. */
export function claimMessage(payee: string, isrc: string, proof: string, expires: number): Buffer {
  const parts = [
    xdr.ScVal.scvSymbol(TAG),
    xdr.ScVal.scvBytes(hash(Buffer.from(PASSPHRASE))),
    new Address(deployment.registry).toScVal(),
    new Address(payee).toScVal(),
    nativeToScVal(isrc, { type: "string" }),
    nativeToScVal(proof, { type: "string" }),
    nativeToScVal(BigInt(expires), { type: "u64" }),
  ];
  return Buffer.from(xdr.ScVal.scvVec(parts).toXDR());
}

export function signPageCheck(payee: string, isrc: string, proof: string): SignedPageCheck {
  const secret = process.env.VERIFIER_SECRET;
  if (!secret) throw new Error("This server has no verifier key, so it cannot approve claims.");
  const keypair = Keypair.fromRawEd25519Seed(Buffer.from(secret, "hex"));
  const expires = Math.floor(Date.now() / 1000) + VALID_SECS;
  const signature = Buffer.from(keypair.sign(claimMessage(payee, isrc, proof, expires))).toString("hex");
  return { proof, expires, signature };
}
