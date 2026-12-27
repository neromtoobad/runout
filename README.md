# Runout

**A DJ uploads the songs they played, and every producer gets paid in USDC on Stellar, including the ones who have never heard of Stellar.**

Live on Stellar testnet: **https://runout.nerom.site** (no wallet or account needed to try it)

![Runout's home page with recently paid songs](docs/home.jpg)

Every released recording has a code called an ISRC. Runout turns that code into one fixed Stellar address. The address can receive money before the artist signs up and before any contract exists there. When the artist proves who they are, the contract is created at that address and pays out.

## Who it is for

Club DJs who want some of their fee to reach the people whose music they played, and the producers of that music.

Aslice proved the demand. It moved [over $422,000 from 935 DJs to more than 27,000 producers](https://ra.co/news/81207) before closing in September 2024. The money went through the company, and producers who had not registered had [until the end of that year](https://cdm.link/2024/09/aslice-rip/) to sign up for theirs. With Runout, nobody holds the money. It sits at the song's own address and does not depend on us staying in business.

## Try it in two minutes

1. Open [runout.nerom.site](https://runout.nerom.site) and press **Try a sample set**. Ten real songs are matched.
2. Press **Connect wallet to pay**, choose **Use a test wallet**, then **Pay 20 USDC**. The page makes a wallet, gets free test money and pays all ten songs with one signature. It takes about 20 seconds.
3. Open [Try to steal](https://runout.nerom.site/steal) and press **Start**, then **Try all five**. Each theft is really sent to Stellar and refused there, with a link to the failed transaction. No wallet needed. It takes about a minute and a half.
4. Open [For artists](https://runout.nerom.site/artists) and press **Pay a demo song**, then claim it as the made-up demo artist. The payout unlocks after three minutes.

## Run it

You need Node 22.12 or newer.

```bash
git clone https://github.com/neromtoobad/runout && cd runout && npm ci
```

Then start it with one command:

```bash
npm start
```

Open http://localhost:3000. No settings are needed. Your copy uses the same testnet contract, and asks the hosted server to approve claims because only that server holds the approval key. [.env.example](.env.example) lists the optional settings.

| Command | What it does |
|---|---|
| `npm run check:live` | Pays, claims, takes back money and tries to steal on the live contract, and prints PASS or FAIL for each claim below. About two minutes. |
| `npm run check:live -- --full` | Also waits for a claim to pay out. About 5 minutes. |
| `npm test` | Tests for the file importer, song matching, page checker, payment split and error messages |
| `npm run test:contracts` | 20 contract tests. Needs Rust and [stellar-cli](https://developers.stellar.org/docs/tools/cli) 30 or newer. |
| `contracts/deploy.sh` | Deploys your own contracts with your own approval key |

![A song page: money waiting, and a way to claim it](docs/song.jpg)

## How it works

1. **Read the set.** [`lib/parse-set.ts`](lib/parse-set.ts) reads Rekordbox, Serato, Traktor and M3U files, or a pasted list. If a file holds several playlists, you pick the one you played.
2. **Match the songs.** [`lib/deezer.ts`](lib/deezer.ts) finds each song and its ISRC. If the artist or title does not closely match, you have to confirm the song before you can pay.
3. **Pay once.** `pay_set` in [`contracts/registry`](contracts/registry/src/lib.rs) works out each song's address and sends up to 40 payments in one transaction. No contract is created at those addresses yet.
4. **Claim.** The artist puts their Stellar address on their own website, or in their Bandcamp or SoundCloud bio. [`lib/artist-pages.ts`](lib/artist-pages.ts) finds those pages through MusicBrainz, for the main credited artist only, [`lib/page-check.ts`](lib/page-check.ts) reads them, and the server signs what it saw.
5. **Wait, then collect.** The contract checks the signature and starts a waiting period. After it, `finish_claim` creates the [vault contract](contracts/vault/src/lib.rs) at the song's address and pays the artist. If the wrong person got there first, a newer check of the artist's page starts a new claim that takes the song over.

The artist has to hear about it first. Every paid set, song and artist has a share card ([`lib/card.tsx`](lib/card.tsx)) that shows when its link is posted. An artist's page adds up everything waiting for them: [`songsBy`](lib/deezer.ts) lists the songs on their releases, we work out each address without asking the network, and [`findPaidSongs`](lib/chain.ts) reads up to 200 at a time. Here is [Bicep's](https://runout.nerom.site/artist/369056).

## What you can check

Everything here is on testnet. `npm run check:live` tests the rows marked with ✓.

Transaction links open Stellar Expert. If it says a transaction was not found, look the same hash up on Stellar's own server: `https://horizon-testnet.stellar.org/transactions/<hash>`. A refused theft shows `"successful": false` there, like [this one](https://horizon-testnet.stellar.org/transactions/884f9626c615615ba9412b7c2e8661552747e9d97b11d4b6b54620f6704f4a20).

| Claim | Code | Evidence |
|---|---|---|
| One signature pays a whole set ✓ | [`pay_set`](contracts/registry/src/lib.rs#L86) | [10 real songs, 20 USDC, 1.09 XLM fee](https://stellar.expert/explorer/testnet/tx/df1e10d3ff68a4cd8d425c1637ea63bfdbf2b3c3fa3ec84c9cab3cb5b6053867) |
| Songs hold money before a contract exists there ✓ | [`song_address`](contracts/registry/src/lib.rs#L53) | [Glue by Bicep](https://runout.nerom.site/song/GBCFB1700229) |
| A claim needs a signed page check for that exact wallet and song ✓ | [`claim`](contracts/registry/src/lib.rs#L164) | Changed and borrowed checks are refused |
| A page without the address, or not listed for the artist, is refused ✓ | [`check-page`](app/api/check-page/route.ts) | Tested against Bicep's real Bandcamp page |
| A DJ can take their payment back during the waiting period ✓ | [`take_back`](contracts/registry/src/lib.rs#L301) | [Transaction](https://stellar.expert/explorer/testnet/tx/60cb4b1cc16a80197c5860f72b752af944330b35708966ea2728e2523c5f4c9b) |
| A newer page check replaces a wrong claim, and an old check cannot be reused ✓ | [`claim`](contracts/registry/src/lib.rs#L164) | [Test](contracts/registry/src/test.rs) `an_old_check_cannot_undo_a_newer_one` |
| A made-up approval is refused ✓ | [`forgeApproval`](lib/steal.ts) | [Failed transaction](https://stellar.expert/explorer/testnet/tx/884f9626c615615ba9412b7c2e8661552747e9d97b11d4b6b54620f6704f4a20) |
| The artist's approval is no use to anyone else ✓ | [`copyApproval`](lib/steal.ts) | [Failed transaction](https://stellar.expert/explorer/testnet/tx/0b617be767ca3a2eb48d4f17d08b1927aac18ab39ba0fbf08ca1adcaabb77885) |
| An approval for one song does not work on another ✓ | [`swapSong`](lib/steal.ts) | [Failed transaction](https://stellar.expert/explorer/testnet/tx/5b90a20cb3accf9cda8138c1c926f65822c992458a084f25bbdec6b8f6b4f719) |
| Nobody can collect before the wait is over ✓ | [`skipWait`](lib/steal.ts) | [Failed transaction](https://stellar.expert/explorer/testnet/tx/f93300635f4d1282e8ae5e7a202ac614a1149cb8b73e80f30b1c345641cb6d03) |
| A finished claim creates the contract and pays the artist ✓ (`--full`) | [`finish_claim`](contracts/registry/src/lib.rs#L257) | [Transaction](https://stellar.expert/explorer/testnet/tx/d5a2e3eba48e4130073a71a011971382ea77829c7343188623365104cfbf74a0) |
| Later payments are the artist's to collect ✓ (`--full`) | [`withdraw`](contracts/registry/src/lib.rs#L282) | [Transaction](https://stellar.expert/explorer/testnet/tx/21a5b9e82b5507fc0bb948daf0335bc3803072237b046639a96a32d033476c90) |
| A wrong payout can be corrected: a new claim pauses collecting and can take the song over ✓ (`--full` tests the pause) | [`withdraw`](contracts/registry/src/lib.rs#L282) | [Demo song taken over after a payout](https://stellar.expert/explorer/testnet/tx/4241da37d8e7bbe5af1fe654e7563f9dd6ed6618c2f1f14ae1d38765ff5c9500) |

| Contract | Address |
|---|---|
| Registry | [`CBRTRP6O3MKJZYL5ZSMSUUIYXYKQJHZ4R75JKCXD3JOQ57QLPBBE2PPW`](https://stellar.expert/explorer/testnet/contract/CBRTRP6O3MKJZYL5ZSMSUUIYXYKQJHZ4R75JKCXD3JOQ57QLPBBE2PPW) |
| USDC (Circle's testnet token) | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

Built with Protocol 30, Soroban SDK 30, Stellar SDK 17 and the Varial wallet SDK 7.

## Who you have to trust

- **Nobody can move the money by hand.** The contracts have no admin, no upgrade function and no pause.
- **The page checker is trusted to read pages honestly.** Its key can only say "this page shows this address". It cannot move money, but a stolen key could open false claims, including on songs that already have an owner. The waiting period exists for that: DJs can take their money back before a false claim pays out. A newer check of the artist's page with a different address replaces the claim and restarts the wait, even after a payout. Money already collected by a false claimant is gone.
- **MusicBrainz is trusted to list the right pages.** Anyone can edit it, so a bad edit could point a claim at the wrong page. The waiting period and a newer check by the real artist are the only protections today.
- **If nobody claims,** each DJ can take back their own payment 30 days after they last paid that song.
- **Once an artist owns a song, payments to it are final.** The payment page says so.

## What is not real or not finished

- **Testnet only.** No real money moves. The contracts have not been audited.
- **The waiting period is 3 minutes here** so it can be tried. With real money it should be about a week, and the refund date about a year.
- **Demo songs are made up.** Their codes start with `ZZRUN`, and their artist's page always shows your address. They exist so anyone can try a claim.
- **No real artist has claimed a song yet.** Bandcamp, SoundCloud and website checks are tested on real pages that do not have an address, and on sample pages that do.
- **File import is tested on samples** written to match each program's format, not on exports from a working DJ's laptop.
- **Not every song can be claimed yet.** MusicBrainz has to list the song's exact ISRC and a page for its main artist. That was true for 7 of the 10 songs in our sample set on December 27. The other artists would have to add theirs. We do not search by name, because someone with the same name could be paid.
- **One artist per song.** The main credited artist gets everything. There are no splits with guests, collaborators or labels, and an ISRC does not prove who owns a recording. The same recording can also have more than one ISRC.
- **Artists are not told automatically.** Someone has to send them the link. An artist's page covers their 40 newest releases on Deezer, so an older song may be missing from the total. It is still on its own page.
- **Payments compete for a number.** Every paid set takes the next number from one counter, so when several people pay in the same few seconds the network accepts one and turns the others down. The app builds those again and resends them ([`submit`](lib/chain.ts)), but someone using a wallet extension would have to approve again. A busy launch needs set numbers that do not come from a shared counter.
- **Warnings about claims are not sent.** A DJ has to visit the song page to see that a claim is open.
- **Song details come from Deezer's public API,** which is for non-commercial use. A real launch needs a licensed catalogue. Only [`lib/deezer.ts`](lib/deezer.ts) would change.
- **Varial wallet support is built but has not been tested with the extension.** Everything above was done with the test wallet.

## Built for Stellar Hacks: Full Orbit

All code was written during the event, starting December 27, 2026, with Claude Code. Nothing was carried over from earlier projects. `lib/registry-client.ts` is generated by `stellar contract bindings typescript`.

MIT licensed, except the Archivo font files in [`assets`](assets/LICENSE.txt), which use the SIL Open Font License. Song details and covers come from [Deezer](https://www.deezer.com), and artist links from [MusicBrainz](https://musicbrainz.org).
