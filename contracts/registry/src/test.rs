extern crate std;
use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    vec, IntoVal,
};

mod vault_wasm {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/runout_vault.wasm");
}

const WAIT: u64 = 600;
const REFUND: u64 = 365 * 24 * 3600;
const START: u64 = 1_800_000_000;
const SONG: &str = "GBCFB1700229";
const OTHER: &str = "GBXNG2051002";
const PAGE: &str = "https://artist.example/";

struct World {
    env: Env,
    registry: RegistryClient<'static>,
    token: Address,
    verifier: SigningKey,
    dj: Address,
    artist: Address,
}

fn world() -> World {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(START);
    let issuer = Address::generate(&env);
    let token = env.register_stellar_asset_contract_v2(issuer).address();
    let verifier = SigningKey::from_bytes(&[7; 32]);
    let config = Config {
        token: token.clone(),
        vault_wasm: env.deployer().upload_contract_wasm(vault_wasm::WASM),
        verifier: BytesN::from_array(&env, verifier.verifying_key().as_bytes()),
        wait_secs: WAIT,
        refund_secs: REFUND,
    };
    let registry = RegistryClient::new(&env, &env.register(Registry, (config,)));
    let dj = Address::generate(&env);
    StellarAssetClient::new(&env, &token).mint(&dj, &1_000_000);
    let artist = Address::generate(&env);
    World {
        env,
        registry,
        token,
        verifier,
        dj,
        artist,
    }
}

impl World {
    fn s(&self, text: &str) -> String {
        String::from_str(&self.env, text)
    }
    fn balance(&self, who: &Address) -> i128 {
        TokenClient::new(&self.env, &self.token).balance(who)
    }
    fn wait(&self, secs: u64) {
        let now = self.env.ledger().timestamp();
        self.env.ledger().set_timestamp(now + secs);
    }
    fn pay(&self, who: &Address, lines: &[(&str, i128)]) -> u32 {
        self.registry
            .pay_set(who, &self.s("Friday"), &self.lines(lines))
    }
    fn lines(&self, lines: &[(&str, i128)]) -> Vec<Line> {
        let mut out = Vec::new(&self.env);
        for (isrc, amount) in lines {
            out.push_back(Line {
                isrc: self.s(isrc),
                amount: *amount,
            });
        }
        out
    }
    fn sign(&self, key: &SigningKey, payee: &Address, isrc: &str, expires: u64) -> BytesN<64> {
        let message = self
            .registry
            .claim_message(payee, &self.s(isrc), &self.s(PAGE), &expires);
        let bytes: std::vec::Vec<u8> = message.iter().collect();
        BytesN::from_array(&self.env, &key.sign(&bytes).to_bytes())
    }
    fn claim(&self, payee: &Address, isrc: &str) -> u64 {
        let expires = self.env.ledger().timestamp() + 300;
        let signature = self.sign(&self.verifier, payee, isrc, expires);
        self.registry
            .claim(payee, &self.s(isrc), &self.s(PAGE), &expires, &signature)
    }
}

#[test]
fn a_song_can_be_paid_before_anyone_claims_it() {
    let w = world();
    let address = w.registry.song_address(&w.s(SONG));
    let id = w.pay(&w.dj, &[(SONG, 300), (OTHER, 200)]);

    assert_eq!(id, 1);
    assert_eq!(w.balance(&address), 300);
    assert_eq!(w.balance(&w.dj), 999_500);
    let song = w.registry.song(&w.s(SONG));
    assert_eq!((song.paid, song.vault_open, song.owner), (300, false, None));
    assert_eq!(song.sets, vec![&w.env, 1]);
    let set = w.registry.set(&1).unwrap();
    assert_eq!(
        (set.total, set.payer, set.lines.len()),
        (500, w.dj.clone(), 2)
    );
}

#[test]
fn the_vault_opens_at_the_address_people_already_paid() {
    let w = world();
    let address = w.registry.song_address(&w.s(SONG));
    w.pay(&w.dj, &[(SONG, 300)]);
    w.claim(&w.artist, SONG);
    w.wait(WAIT);
    assert_eq!(w.registry.finish_claim(&w.s(SONG)), 300);

    assert_eq!(w.balance(&w.artist), 300);
    assert_eq!(w.balance(&address), 0);
    // Code now exists at that same address and answers to the registry.
    assert_eq!(
        vault_wasm::Client::new(&w.env, &address).registry(),
        w.registry.address
    );
}

#[test]
fn owner_collects_later_payments_and_they_are_final() {
    let w = world();
    w.pay(&w.dj, &[(SONG, 300)]);
    w.claim(&w.artist, SONG);
    w.wait(WAIT);
    w.registry.finish_claim(&w.s(SONG));

    w.pay(&w.dj, &[(SONG, 50)]);
    w.wait(REFUND * 2);
    assert_eq!(
        w.registry.try_take_back(&w.dj, &w.s(SONG)),
        Err(Ok(Error::AlreadyOwned))
    );
    assert_eq!(w.registry.withdraw(&w.s(SONG), &w.token, &w.artist), 50);
    assert_eq!(w.balance(&w.artist), 350);
    assert_eq!(
        w.registry.try_withdraw(&w.s(SONG), &w.token, &w.artist),
        Err(Ok(Error::NothingThere))
    );
}

#[test]
fn money_sent_straight_to_the_address_reaches_the_artist() {
    let w = world();
    let address = w.registry.song_address(&w.s(SONG));
    TokenClient::new(&w.env, &w.token).transfer(&w.dj, &address, &40);
    w.claim(&w.artist, SONG);
    w.wait(WAIT);
    assert_eq!(w.registry.finish_claim(&w.s(SONG)), 40);
}

#[test]
fn a_claim_cannot_pay_out_early() {
    let w = world();
    w.pay(&w.dj, &[(SONG, 300)]);
    assert_eq!(
        w.registry.try_finish_claim(&w.s(SONG)),
        Err(Ok(Error::NoClaim))
    );
    w.claim(&w.artist, SONG);
    w.wait(WAIT - 1);
    assert_eq!(
        w.registry.try_finish_claim(&w.s(SONG)),
        Err(Ok(Error::StillWaiting))
    );
}

#[test]
fn only_the_verifier_can_vouch_for_a_page() {
    let w = world();
    let expires = START + 300;
    let stranger = SigningKey::from_bytes(&[9; 32]);
    let bad = w.sign(&stranger, &w.artist, SONG, expires);
    assert!(w
        .registry
        .try_claim(&w.artist, &w.s(SONG), &w.s(PAGE), &expires, &bad)
        .is_err());
}

#[test]
fn a_signature_cannot_be_moved_to_another_song_person_or_page() {
    let w = world();
    let expires = START + 300;
    let good = w.sign(&w.verifier, &w.artist, SONG, expires);
    let thief = Address::generate(&w.env);
    let r = &w.registry;
    assert!(r
        .try_claim(&w.artist, &w.s(OTHER), &w.s(PAGE), &expires, &good)
        .is_err());
    assert!(r
        .try_claim(&thief, &w.s(SONG), &w.s(PAGE), &expires, &good)
        .is_err());
    assert!(r
        .try_claim(
            &w.artist,
            &w.s(SONG),
            &w.s("https://x.example/"),
            &expires,
            &good
        )
        .is_err());
    assert!(r
        .try_claim(&w.artist, &w.s(SONG), &w.s(PAGE), &(expires + 1), &good)
        .is_err());
    assert!(r
        .try_claim(&w.artist, &w.s(SONG), &w.s(PAGE), &expires, &good)
        .is_ok());
}

#[test]
fn an_old_page_check_expires() {
    let w = world();
    let expires = START + 300;
    let signature = w.sign(&w.verifier, &w.artist, SONG, expires);
    w.wait(301);
    assert_eq!(
        w.registry
            .try_claim(&w.artist, &w.s(SONG), &w.s(PAGE), &expires, &signature),
        Err(Ok(Error::ProofExpired))
    );
}

#[test]
fn repeating_a_claim_keeps_its_clock_but_a_new_address_restarts_it() {
    let w = world();
    assert_eq!(w.claim(&w.artist, SONG), START + WAIT);
    w.wait(100);
    assert_eq!(w.claim(&w.artist, SONG), START + WAIT);
    w.wait(1);
    let new_address = Address::generate(&w.env);
    assert_eq!(w.claim(&new_address, SONG), START + 101 + WAIT);
    assert_eq!(
        w.registry.open_claim(&w.s(SONG)).unwrap().payee,
        new_address
    );
}

#[test]
fn an_old_check_cannot_undo_a_newer_one() {
    let w = world();
    let thief = Address::generate(&w.env);
    let expires = START + 300;
    let old = w.sign(&w.verifier, &thief, SONG, expires);
    let replay = || {
        w.registry
            .try_claim(&thief, &w.s(SONG), &w.s(PAGE), &expires, &old)
    };
    assert!(replay().is_ok());
    w.wait(1);
    w.claim(&w.artist, SONG);
    assert_eq!(replay(), Err(Ok(Error::OldProof)));
    assert_eq!(w.registry.open_claim(&w.s(SONG)).unwrap().payee, w.artist);
}

#[test]
fn a_wrong_payout_can_be_corrected_by_a_newer_check() {
    let w = world();
    let thief = Address::generate(&w.env);
    w.claim(&thief, SONG);
    w.wait(WAIT);
    w.registry.finish_claim(&w.s(SONG));
    w.pay(&w.dj, &[(SONG, 50)]);

    // The real artist claims, and the thief can no longer collect.
    w.claim(&w.artist, SONG);
    assert_eq!(
        w.registry.try_withdraw(&w.s(SONG), &w.token, &thief),
        Err(Ok(Error::Disputed))
    );
    assert_eq!(
        w.registry.try_finish_claim(&w.s(SONG)),
        Err(Ok(Error::StillWaiting))
    );
    w.wait(WAIT);
    assert_eq!(w.registry.finish_claim(&w.s(SONG)), 50);
    assert_eq!(w.balance(&w.artist), 50);
    assert_eq!(w.registry.song(&w.s(SONG)).owner, Some(w.artist.clone()));
}

#[test]
fn an_owner_whose_page_still_shows_them_stops_a_wrong_claim() {
    let w = world();
    w.claim(&w.artist, SONG);
    w.wait(WAIT);
    w.registry.finish_claim(&w.s(SONG));
    w.pay(&w.dj, &[(SONG, 50)]);

    w.claim(&Address::generate(&w.env), SONG);
    w.wait(1);
    w.claim(&w.artist, SONG);
    assert_eq!(w.registry.open_claim(&w.s(SONG)), None);
    assert_eq!(w.registry.withdraw(&w.s(SONG), &w.token, &w.artist), 50);
}

#[test]
fn an_owner_has_nothing_to_claim_twice() {
    let w = world();
    w.claim(&w.artist, SONG);
    w.wait(WAIT);
    w.registry.finish_claim(&w.s(SONG));
    let expires = START + WAIT + 300;
    let signature = w.sign(&w.verifier, &w.artist, SONG, expires);
    assert_eq!(
        w.registry
            .try_claim(&w.artist, &w.s(SONG), &w.s(PAGE), &expires, &signature),
        Err(Ok(Error::AlreadyOwned))
    );
}

#[test]
fn a_payer_can_pull_out_while_a_claim_waits() {
    let w = world();
    let second = Address::generate(&w.env);
    StellarAssetClient::new(&w.env, &w.token).mint(&second, &100);
    w.pay(&w.dj, &[(SONG, 300)]);
    w.pay(&second, &[(SONG, 100)]);
    assert_eq!(
        w.registry.try_take_back(&w.dj, &w.s(SONG)),
        Err(Ok(Error::TooEarly))
    );

    w.claim(&w.artist, SONG);
    assert_eq!(w.registry.take_back(&w.dj, &w.s(SONG)), 300);
    assert_eq!(w.balance(&w.dj), 1_000_000);
    assert_eq!(
        w.registry.try_take_back(&w.dj, &w.s(SONG)),
        Err(Ok(Error::NothingThere))
    );

    // The other payer's money is untouched and still goes to the artist.
    w.wait(WAIT);
    assert_eq!(
        w.registry.try_take_back(&second, &w.s(SONG)),
        Err(Ok(Error::TooEarly))
    );
    assert_eq!(w.registry.finish_claim(&w.s(SONG)), 100);
}

#[test]
fn unclaimed_money_goes_back_after_the_deadline() {
    let w = world();
    w.pay(&w.dj, &[(SONG, 300)]);
    w.wait(REFUND - 1);
    assert_eq!(
        w.registry.try_take_back(&w.dj, &w.s(SONG)),
        Err(Ok(Error::TooEarly))
    );
    w.wait(1);
    assert_eq!(w.registry.take_back(&w.dj, &w.s(SONG)), 300);
    assert_eq!(w.registry.song(&w.s(SONG)).paid, 0);
}

#[test]
fn a_song_works_again_after_a_refund_opened_its_vault() {
    let w = world();
    w.pay(&w.dj, &[(SONG, 300)]);
    w.wait(REFUND);
    w.registry.take_back(&w.dj, &w.s(SONG));
    w.pay(&w.dj, &[(SONG, 70)]);
    w.claim(&w.artist, SONG);
    w.wait(WAIT);
    assert_eq!(w.registry.finish_claim(&w.s(SONG)), 70);
}

#[test]
fn bad_input_is_refused() {
    let w = world();
    let title = w.s("Friday");
    for bad in [
        "gbcfb1700229",
        "GB-CFB170022",
        "GBCFB170022",
        "GBCFB17002299",
        "1BCFB1700229",
        "GBCFB17O0229",
    ] {
        assert_eq!(
            w.registry.try_song_address(&w.s(bad)),
            Err(Ok(Error::BadIsrc)),
            "{bad}"
        );
    }
    let r = &w.registry;
    assert_eq!(
        r.try_pay_set(&w.dj, &title, &w.lines(&[])),
        Err(Ok(Error::BadLineCount))
    );
    assert_eq!(
        r.try_pay_set(&w.dj, &title, &w.lines(&[(SONG, 0)])),
        Err(Ok(Error::BadAmount))
    );
    assert_eq!(
        r.try_pay_set(&w.dj, &title, &w.lines(&[(SONG, -5)])),
        Err(Ok(Error::BadAmount))
    );
    let too_many = w.lines(&[(SONG, 1); 41]);
    assert_eq!(
        r.try_pay_set(&w.dj, &title, &too_many),
        Err(Ok(Error::BadLineCount))
    );
    let long = w.s(&"a".repeat(201));
    assert_eq!(
        r.try_pay_set(&w.dj, &long, &w.lines(&[(SONG, 1)])),
        Err(Ok(Error::TextTooLong))
    );
    assert_eq!(w.balance(&w.dj), 1_000_000);
}

#[test]
fn the_same_song_twice_in_a_set_adds_up() {
    let w = world();
    w.pay(&w.dj, &[(SONG, 10), (SONG, 15)]);
    assert_eq!(w.registry.payment(&w.s(SONG), &w.dj).unwrap().amount, 25);
}

#[test]
fn a_song_remembers_only_recent_sets() {
    let w = world();
    for _ in 0..RECENT_SETS + 3 {
        w.pay(&w.dj, &[(SONG, 1)]);
    }
    let sets = w.registry.song(&w.s(SONG)).sets;
    assert_eq!(
        (sets.len(), sets.first(), sets.last()),
        (RECENT_SETS, Some(4), Some(RECENT_SETS + 3))
    );
}

/// These run without blanket approval, so a missing auth check would show up.
#[test]
fn nobody_else_can_move_the_money() {
    let w = world();
    w.pay(&w.dj, &[(SONG, 300)]);
    w.claim(&w.artist, SONG);
    let thief = Address::generate(&w.env);
    let address = w.registry.song_address(&w.s(SONG));

    w.env.set_auths(&[]);
    assert!(w.registry.try_take_back(&w.dj, &w.s(SONG)).is_err());
    assert!(w
        .registry
        .try_pay_set(&w.dj, &w.s("x"), &w.lines(&[(SONG, 1)]))
        .is_err());

    // finish_claim needs no approval, and still pays only the artist.
    w.wait(WAIT);
    w.registry.finish_claim(&w.s(SONG));
    assert_eq!(w.balance(&w.artist), 300);

    TokenClient::new(&w.env, &w.token)
        .mock_auths(&[MockAuth {
            address: &w.dj,
            invoke: &MockAuthInvoke {
                contract: &w.token,
                fn_name: "transfer",
                args: (&w.dj, &address, 80i128).into_val(&w.env),
                sub_invokes: &[],
            },
        }])
        .transfer(&w.dj, &address, &80);
    w.env.set_auths(&[]);
    assert!(w
        .registry
        .try_withdraw(&w.s(SONG), &w.token, &thief)
        .is_err());
    assert!(vault_wasm::Client::new(&w.env, &address)
        .try_send(&w.token, &thief, &80)
        .is_err());
    assert_eq!(w.balance(&address), 80);
}
