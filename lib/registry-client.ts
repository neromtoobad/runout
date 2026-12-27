import { Buffer } from "buffer";
import { Address } from "@stellar/stellar-sdk";
import {
  AssembledTransaction,
  Client as ContractClient,
  ClientOptions as ContractClientOptions,
  MethodOptions,
  Result,
  Spec as ContractSpec,
} from "@stellar/stellar-sdk/contract";
import type {
  u32,
  i32,
  u64,
  i64,
  u128,
  i128,
  u256,
  i256,
  Option,
  Timepoint,
  Duration,
} from "@stellar/stellar-sdk/contract";
export * from "@stellar/stellar-sdk";
export * as contract from "@stellar/stellar-sdk/contract";
export * as rpc from "@stellar/stellar-sdk/rpc";

if (typeof window !== "undefined") {
  //@ts-ignore Buffer exists
  window.Buffer = window.Buffer || Buffer;
}


export const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CBRTRP6O3MKJZYL5ZSMSUUIYXYKQJHZ4R75JKCXD3JOQ57QLPBBE2PPW",
  }
} as const


export interface Line {
  amount: i128;
  isrc: string;
}


export interface Song {
  /**
 * Expiry of the newest page check used here. Older checks are refused.
 */
last_check: u64;
  owner: Option<string>;
  /**
 * Paid through sets, minus anything taken back.
 */
paid: i128;
  /**
 * Most recent sets that included this song.
 */
sets: Array<u32>;
  vault_open: boolean;
}


export interface Claim {
  payee: string;
  proof: string;
  ready_at: u64;
}

/**
 * Numbered from 101 because the USDC token uses 1 to 13 for its own errors.
 */
export const Errors = {
  101: {message:"BadIsrc"},
  102: {message:"BadLineCount"},
  103: {message:"BadAmount"},
  104: {message:"TextTooLong"},
  105: {message:"ProofExpired"},
  106: {message:"AlreadyOwned"},
  107: {message:"NoClaim"},
  108: {message:"StillWaiting"},
  109: {message:"NotOwned"},
  110: {message:"NothingThere"},
  111: {message:"TooEarly"},
  112: {message:"OldProof"},
  113: {message:"Disputed"}
}


/**
 * Fixed when the registry is deployed. Nothing can change it later.
 */
export interface Config {
  /**
 * How long until an unclaimed payment can be taken back.
 */
refund_secs: u64;
  /**
 * The token sets are paid in (USDC).
 */
token: string;
  /**
 * Code deployed at each song's address.
 */
vault_wasm: Buffer;
  /**
 * Public key that signs page checks.
 */
verifier: Buffer;
  /**
 * How long a claim waits before it pays out.
 */
wait_secs: u64;
}


export interface PaidSet {
  lines: Array<Line>;
  paid_at: u64;
  payer: string;
  title: string;
  total: i128;
}


export interface Payment {
  amount: i128;
  last_paid: u64;
}







export interface Client {
  /**
   * Construct and simulate a set transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  set: ({id}: {id: u32}, options?: MethodOptions) => Promise<AssembledTransaction<Option<PaidSet>>>

  /**
   * Construct and simulate a song transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  song: ({isrc}: {isrc: string}, options?: MethodOptions) => Promise<AssembledTransaction<Song>>

  /**
   * Construct and simulate a claim transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Start a claim. `signature` is the verifier's statement that the page at
   * `proof` belongs to the song's artist and shows `payee`.
   */
  claim: ({payee, isrc, proof, expires, signature}: {payee: string, isrc: string, proof: string, expires: u64, signature: Buffer}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a config transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  config: (options?: MethodOptions) => Promise<AssembledTransaction<Config>>

  /**
   * Construct and simulate a pay_set transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Pay every song in a set with one signature. Returns the set's number.
   */
  pay_set: ({payer, title, lines}: {payer: string, title: string, lines: Array<Line>}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u32>>>

  /**
   * Construct and simulate a payment transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * What this payer has put toward a song and could still get back.
   */
  payment: ({isrc, payer}: {isrc: string, payer: string}, options?: MethodOptions) => Promise<AssembledTransaction<Option<Payment>>>

  /**
   * Construct and simulate a withdraw transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * The song's owner collects anything paid since, in any token. Collecting
   * stops while someone else has an open claim, until that claim is settled.
   */
  withdraw: ({isrc, token, to}: {isrc: string, token: string, to: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a set_count transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  set_count: (options?: MethodOptions) => Promise<AssembledTransaction<u32>>

  /**
   * Construct and simulate a take_back transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * A payer gets their own money back, either because they do not believe an
   * open claim, or because nobody claimed the song in time.
   */
  take_back: ({payer, isrc}: {payer: string, isrc: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a open_claim transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * The claim now waiting on a song, if any.
   */
  open_claim: ({isrc}: {isrc: string}, options?: MethodOptions) => Promise<AssembledTransaction<Option<Claim>>>

  /**
   * Construct and simulate a finish_claim transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * After the wait, hand the song to the artist and pay out what is there.
   * Anyone may call this; the money can only go to the claim's payee.
   */
  finish_claim: ({isrc}: {isrc: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a song_address transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * The fixed address for a song. Works whether or not anyone has paid it.
   */
  song_address: ({isrc}: {isrc: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<string>>>

  /**
   * Construct and simulate a claim_message transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * The exact bytes the verifier signs.
   */
  claim_message: ({payee, isrc, proof, expires}: {payee: string, isrc: string, proof: string, expires: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Buffer>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {config}: {config: Config},
    /** Options for initializing a Client as well as for calling a method, with extras specific to deploying. */
    options: MethodOptions &
      Omit<ContractClientOptions, "contractId"> & {
        /** The hash of the Wasm blob, which must already be installed on-chain. */
        wasmHash: Buffer | string;
        /** Salt used to generate the contract's ID. Passed through to {@link Operation.createCustomContract}. Default: random. */
        salt?: Buffer | Uint8Array;
        /** The format used to decode `wasmHash`, if it's provided as a string. */
        format?: "hex" | "base64";
      }
  ): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({config}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAAAAAAAAAAAAADc2V0AAAAAAEAAAAAAAAAAmlkAAAAAAAEAAAAAQAAA+gAAAfQAAAAB1BhaWRTZXQA",
        "AAAAAAAAAAAAAAAEc29uZwAAAAEAAAAAAAAABGlzcmMAAAAQAAAAAQAAB9AAAAAEU29uZw==",
        "AAAAAAAAAH9TdGFydCBhIGNsYWltLiBgc2lnbmF0dXJlYCBpcyB0aGUgdmVyaWZpZXIncyBzdGF0ZW1lbnQgdGhhdCB0aGUgcGFnZSBhdApgcHJvb2ZgIGJlbG9uZ3MgdG8gdGhlIHNvbmcncyBhcnRpc3QgYW5kIHNob3dzIGBwYXllZWAuAAAAAAVjbGFpbQAAAAAAAAUAAAAAAAAABXBheWVlAAAAAAAAEwAAAAAAAAAEaXNyYwAAABAAAAAAAAAABXByb29mAAAAAAAAEAAAAAAAAAAHZXhwaXJlcwAAAAAGAAAAAAAAAAlzaWduYXR1cmUAAAAAAAPuAAAAQAAAAAEAAAPpAAAABgAAB9AAAAAFRXJyb3IAAAA=",
        "AAAAAAAAAAAAAAAGY29uZmlnAAAAAAAAAAAAAQAAB9AAAAAGQ29uZmlnAAA=",
        "AAAAAAAAAEVQYXkgZXZlcnkgc29uZyBpbiBhIHNldCB3aXRoIG9uZSBzaWduYXR1cmUuIFJldHVybnMgdGhlIHNldCdzIG51bWJlci4AAAAAAAAHcGF5X3NldAAAAAADAAAAAAAAAAVwYXllcgAAAAAAABMAAAAAAAAABXRpdGxlAAAAAAAAEAAAAAAAAAAFbGluZXMAAAAAAAPqAAAH0AAAAARMaW5lAAAAAQAAA+kAAAAEAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAAAAAD9XaGF0IHRoaXMgcGF5ZXIgaGFzIHB1dCB0b3dhcmQgYSBzb25nIGFuZCBjb3VsZCBzdGlsbCBnZXQgYmFjay4AAAAAB3BheW1lbnQAAAAAAgAAAAAAAAAEaXNyYwAAABAAAAAAAAAABXBheWVyAAAAAAAAEwAAAAEAAAPoAAAH0AAAAAdQYXltZW50AA==",
        "AAAAAAAAAJBUaGUgc29uZydzIG93bmVyIGNvbGxlY3RzIGFueXRoaW5nIHBhaWQgc2luY2UsIGluIGFueSB0b2tlbi4gQ29sbGVjdGluZwpzdG9wcyB3aGlsZSBzb21lb25lIGVsc2UgaGFzIGFuIG9wZW4gY2xhaW0sIHVudGlsIHRoYXQgY2xhaW0gaXMgc2V0dGxlZC4AAAAId2l0aGRyYXcAAAADAAAAAAAAAARpc3JjAAAAEAAAAAAAAAAFdG9rZW4AAAAAAAATAAAAAAAAAAJ0bwAAAAAAEwAAAAEAAAPpAAAACwAAB9AAAAAFRXJyb3IAAAA=",
        "AAAAAAAAAAAAAAAJc2V0X2NvdW50AAAAAAAAAAAAAAEAAAAE",
        "AAAAAAAAAIBBIHBheWVyIGdldHMgdGhlaXIgb3duIG1vbmV5IGJhY2ssIGVpdGhlciBiZWNhdXNlIHRoZXkgZG8gbm90IGJlbGlldmUgYW4Kb3BlbiBjbGFpbSwgb3IgYmVjYXVzZSBub2JvZHkgY2xhaW1lZCB0aGUgc29uZyBpbiB0aW1lLgAAAAl0YWtlX2JhY2sAAAAAAAACAAAAAAAAAAVwYXllcgAAAAAAABMAAAAAAAAABGlzcmMAAAAQAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAAAAAChUaGUgY2xhaW0gbm93IHdhaXRpbmcgb24gYSBzb25nLCBpZiBhbnkuAAAACm9wZW5fY2xhaW0AAAAAAAEAAAAAAAAABGlzcmMAAAAQAAAAAQAAA+gAAAfQAAAABUNsYWltAAAA",
        "AAAAAAAAAIhBZnRlciB0aGUgd2FpdCwgaGFuZCB0aGUgc29uZyB0byB0aGUgYXJ0aXN0IGFuZCBwYXkgb3V0IHdoYXQgaXMgdGhlcmUuCkFueW9uZSBtYXkgY2FsbCB0aGlzOyB0aGUgbW9uZXkgY2FuIG9ubHkgZ28gdG8gdGhlIGNsYWltJ3MgcGF5ZWUuAAAADGZpbmlzaF9jbGFpbQAAAAEAAAAAAAAABGlzcmMAAAAQAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==",
        "AAAAAAAAAEZUaGUgZml4ZWQgYWRkcmVzcyBmb3IgYSBzb25nLiBXb3JrcyB3aGV0aGVyIG9yIG5vdCBhbnlvbmUgaGFzIHBhaWQgaXQuAAAAAAAMc29uZ19hZGRyZXNzAAAAAQAAAAAAAAAEaXNyYwAAABAAAAABAAAD6QAAABMAAAfQAAAABUVycm9yAAAA",
        "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAEAAAAAAAAABmNvbmZpZwAAAAAH0AAAAAZDb25maWcAAAAAAAA=",
        "AAAAAAAAACNUaGUgZXhhY3QgYnl0ZXMgdGhlIHZlcmlmaWVyIHNpZ25zLgAAAAANY2xhaW1fbWVzc2FnZQAAAAAAAAQAAAAAAAAABXBheWVlAAAAAAAAEwAAAAAAAAAEaXNyYwAAABAAAAAAAAAABXByb29mAAAAAAAAEAAAAAAAAAAHZXhwaXJlcwAAAAAGAAAAAQAAAA4=",
        "AAAAAQAAAAAAAAAAAAAABExpbmUAAAACAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAABGlzcmMAAAAQ",
        "AAAAAQAAAAAAAAAAAAAABFNvbmcAAAAFAAAAREV4cGlyeSBvZiB0aGUgbmV3ZXN0IHBhZ2UgY2hlY2sgdXNlZCBoZXJlLiBPbGRlciBjaGVja3MgYXJlIHJlZnVzZWQuAAAACmxhc3RfY2hlY2sAAAAAAAYAAAAAAAAABW93bmVyAAAAAAAD6AAAABMAAAAtUGFpZCB0aHJvdWdoIHNldHMsIG1pbnVzIGFueXRoaW5nIHRha2VuIGJhY2suAAAAAAAABHBhaWQAAAALAAAAKU1vc3QgcmVjZW50IHNldHMgdGhhdCBpbmNsdWRlZCB0aGlzIHNvbmcuAAAAAAAABHNldHMAAAPqAAAABAAAAAAAAAAKdmF1bHRfb3BlbgAAAAAAAQ==",
        "AAAAAQAAAAAAAAAAAAAABUNsYWltAAAAAAAAAwAAAAAAAAAFcGF5ZWUAAAAAAAATAAAAAAAAAAVwcm9vZgAAAAAAABAAAAAAAAAACHJlYWR5X2F0AAAABg==",
        "AAAABAAAAElOdW1iZXJlZCBmcm9tIDEwMSBiZWNhdXNlIHRoZSBVU0RDIHRva2VuIHVzZXMgMSB0byAxMyBmb3IgaXRzIG93biBlcnJvcnMuAAAAAAAAAAAAAAVFcnJvcgAAAAAAAA0AAAAAAAAAB0JhZElzcmMAAAAAZQAAAAAAAAAMQmFkTGluZUNvdW50AAAAZgAAAAAAAAAJQmFkQW1vdW50AAAAAAAAZwAAAAAAAAALVGV4dFRvb0xvbmcAAAAAaAAAAAAAAAAMUHJvb2ZFeHBpcmVkAAAAaQAAAAAAAAAMQWxyZWFkeU93bmVkAAAAagAAAAAAAAAHTm9DbGFpbQAAAABrAAAAAAAAAAxTdGlsbFdhaXRpbmcAAABsAAAAAAAAAAhOb3RPd25lZAAAAG0AAAAAAAAADE5vdGhpbmdUaGVyZQAAAG4AAAAAAAAACFRvb0Vhcmx5AAAAbwAAAAAAAAAIT2xkUHJvb2YAAABwAAAAAAAAAAhEaXNwdXRlZAAAAHE=",
        "AAAAAQAAAEFGaXhlZCB3aGVuIHRoZSByZWdpc3RyeSBpcyBkZXBsb3llZC4gTm90aGluZyBjYW4gY2hhbmdlIGl0IGxhdGVyLgAAAAAAAAAAAAAGQ29uZmlnAAAAAAAFAAAANkhvdyBsb25nIHVudGlsIGFuIHVuY2xhaW1lZCBwYXltZW50IGNhbiBiZSB0YWtlbiBiYWNrLgAAAAAAC3JlZnVuZF9zZWNzAAAAAAYAAAAiVGhlIHRva2VuIHNldHMgYXJlIHBhaWQgaW4gKFVTREMpLgAAAAAABXRva2VuAAAAAAAAEwAAACVDb2RlIGRlcGxveWVkIGF0IGVhY2ggc29uZydzIGFkZHJlc3MuAAAAAAAACnZhdWx0X3dhc20AAAAAA+4AAAAgAAAAIlB1YmxpYyBrZXkgdGhhdCBzaWducyBwYWdlIGNoZWNrcy4AAAAAAAh2ZXJpZmllcgAAA+4AAAAgAAAAKkhvdyBsb25nIGEgY2xhaW0gd2FpdHMgYmVmb3JlIGl0IHBheXMgb3V0LgAAAAAACXdhaXRfc2VjcwAAAAAAAAY=",
        "AAAAAQAAAAAAAAAAAAAAB1BhaWRTZXQAAAAABQAAAAAAAAAFbGluZXMAAAAAAAPqAAAH0AAAAARMaW5lAAAAAAAAAAdwYWlkX2F0AAAAAAYAAAAAAAAABXBheWVyAAAAAAAAEwAAAAAAAAAFdGl0bGUAAAAAAAAQAAAAAAAAAAV0b3RhbAAAAAAAAAs=",
        "AAAAAQAAAAAAAAAAAAAAB1BheW1lbnQAAAAAAgAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAlsYXN0X3BhaWQAAAAAAAAG",
        "AAAABQAAAAAAAAAAAAAACFNvbmdQYWlkAAAAAQAAAAlzb25nX3BhaWQAAAAAAAADAAAAAAAAAARpc3JjAAAAEAAAAAEAAAAAAAAAA3NldAAAAAAEAAAAAQAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAI=",
        "AAAABQAAAAAAAAAAAAAACVRha2VuQmFjawAAAAAAAAEAAAAKdGFrZW5fYmFjawAAAAAAAwAAAAAAAAAEaXNyYwAAABAAAAABAAAAAAAAAAVwYXllcgAAAAAAABMAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAg==",
        "AAAABQAAAAAAAAAAAAAACVdpdGhkcmF3bgAAAAAAAAEAAAAJd2l0aGRyYXduAAAAAAAAAwAAAAAAAAAEaXNyYwAAABAAAAABAAAAAAAAAAJ0bwAAAAAAEwAAAAAAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAC",
        "AAAABQAAAAAAAAAAAAAAC0NsYWltT3BlbmVkAAAAAAEAAAAMY2xhaW1fb3BlbmVkAAAAAwAAAAAAAAAEaXNyYwAAABAAAAABAAAAAAAAAAVwYXllZQAAAAAAABMAAAAAAAAAAAAAAAhyZWFkeV9hdAAAAAYAAAAAAAAAAg==",
        "AAAABQAAAAAAAAAAAAAADENsYWltU3RvcHBlZAAAAAEAAAANY2xhaW1fc3RvcHBlZAAAAAAAAAIAAAAAAAAABGlzcmMAAAAQAAAAAQAAAAAAAAAFb3duZXIAAAAAAAATAAAAAAAAAAI=",
        "AAAABQAAAAAAAAAAAAAADUNsYWltRmluaXNoZWQAAAAAAAABAAAADmNsYWltX2ZpbmlzaGVkAAAAAAADAAAAAAAAAARpc3JjAAAAEAAAAAEAAAAAAAAABW93bmVyAAAAAAAAEwAAAAAAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAC" ]),
      options
    )
  }
  public readonly fromJSON = {
    set: this.txFromJSON<Option<PaidSet>>,
        song: this.txFromJSON<Song>,
        claim: this.txFromJSON<Result<u64>>,
        config: this.txFromJSON<Config>,
        pay_set: this.txFromJSON<Result<u32>>,
        payment: this.txFromJSON<Option<Payment>>,
        withdraw: this.txFromJSON<Result<i128>>,
        set_count: this.txFromJSON<u32>,
        take_back: this.txFromJSON<Result<i128>>,
        open_claim: this.txFromJSON<Option<Claim>>,
        finish_claim: this.txFromJSON<Result<i128>>,
        song_address: this.txFromJSON<Result<string>>,
        claim_message: this.txFromJSON<Buffer>
  }
}