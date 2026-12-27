#![no_std]
//! Runout registry: turns a song's ISRC into a fixed Stellar address, records
//! who paid it, and hands the money to the artist once they prove who they are.
//!
//! There is no admin. The verifier can only say "this page shows this address".
//! After that a waiting period runs, and every payer can take their own money
//! back during it.
#[cfg(test)]
mod test;
mod types;

use soroban_sdk::{
    contract, contractclient, contractimpl, token, xdr::ToXdr, Address, Bytes, BytesN,
    ContractExecutable, Env, String, Symbol, Vec,
};
pub use types::*;

/// Most songs one payment can cover.
pub const MAX_LINES: u32 = 40;
/// How many recent sets a song remembers.
pub const RECENT_SETS: u32 = 20;
/// Longest title or proof link we store.
const MAX_TEXT: u32 = 200;
/// Storage is renewed to about 120 days, and only once under 30 days remain.
/// Renewing on every payment made fees several times higher for no benefit.
const DAY: u32 = 17_280;
const RENEW_BELOW: u32 = 30 * DAY;
const RENEW_TO: u32 = 120 * DAY;
/// Domain tag for verifier signatures.
const CLAIM_TAG: &str = "runout_claim_v1";

#[contractclient(name = "VaultClient")]
pub trait VaultInterface {
    fn send(env: Env, token: Address, to: Address, amount: i128);
}

#[contract]
pub struct Registry;

#[contractimpl]
impl Registry {
    pub fn __constructor(env: Env, config: Config) {
        env.storage().instance().set(&Key::Config, &config);
    }

    // ---- read ----

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&Key::Config).unwrap()
    }

    /// The fixed address for a song. Works whether or not anyone has paid it.
    pub fn song_address(env: Env, isrc: String) -> Result<Address, Error> {
        let salt = salt(&env, &isrc)?;
        Ok(env
            .deployer()
            .with_current_contract(salt)
            .deployed_address())
    }

    pub fn song(env: Env, isrc: String) -> Song {
        load_song(&env, &isrc)
    }

    /// The claim now waiting on a song, if any.
    pub fn open_claim(env: Env, isrc: String) -> Option<Claim> {
        env.storage().persistent().get(&Key::Claim(isrc))
    }

    /// What this payer has put toward a song and could still get back.
    pub fn payment(env: Env, isrc: String, payer: Address) -> Option<Payment> {
        env.storage().persistent().get(&Key::Payment(isrc, payer))
    }

    pub fn set(env: Env, id: u32) -> Option<PaidSet> {
        env.storage().persistent().get(&Key::Set(id))
    }

    pub fn set_count(env: Env) -> u32 {
        env.storage().instance().get(&Key::SetCount).unwrap_or(0)
    }

    // ---- pay ----

    /// Pay every song in a set with one signature. Returns the set's number.
    pub fn pay_set(
        env: Env,
        payer: Address,
        title: String,
        lines: Vec<Line>,
    ) -> Result<u32, Error> {
        payer.require_auth();
        if lines.is_empty() || lines.len() > MAX_LINES {
            return Err(Error::BadLineCount);
        }
        if title.len() > MAX_TEXT {
            return Err(Error::TextTooLong);
        }

        let id = Self::set_count(env.clone()) + 1;
        let token = token::TokenClient::new(&env, &Self::config(env.clone()).token);
        let now = env.ledger().timestamp();
        let mut total: i128 = 0;

        for line in lines.iter() {
            if line.amount <= 0 {
                return Err(Error::BadAmount);
            }
            let address = Self::song_address(env.clone(), line.isrc.clone())?;
            let mut song = load_song(&env, &line.isrc);
            song.paid += line.amount;
            song.sets.push_back(id);
            if song.sets.len() > RECENT_SETS {
                song.sets.pop_front();
            }
            // Once an artist owns the song a payment is final, so there is no refund to track.
            if song.owner.is_none() {
                let key = Key::Payment(line.isrc.clone(), payer.clone());
                let before: i128 = env
                    .storage()
                    .persistent()
                    .get(&key)
                    .map_or(0, |p: Payment| p.amount);
                save(
                    &env,
                    &key,
                    &Payment {
                        amount: before + line.amount,
                        last_paid: now,
                    },
                );
            }
            save(&env, &Key::Song(line.isrc.clone()), &song);
            token.transfer(&payer, &address, &line.amount);
            total += line.amount;
            SongPaid {
                isrc: line.isrc,
                set: id,
                amount: line.amount,
            }
            .publish(&env);
        }

        save(
            &env,
            &Key::Set(id),
            &PaidSet {
                payer,
                title,
                total,
                paid_at: now,
                lines,
            },
        );
        env.storage().instance().set(&Key::SetCount, &id);
        keep_alive(&env);
        Ok(id)
    }

    // ---- claim ----

    /// Start a claim. `signature` is the verifier's statement that the page at
    /// `proof` belongs to the song's artist and shows `payee`.
    pub fn claim(
        env: Env,
        payee: Address,
        isrc: String,
        proof: String,
        expires: u64,
        signature: BytesN<64>,
    ) -> Result<u64, Error> {
        payee.require_auth();
        salt(&env, &isrc)?;
        if proof.len() > MAX_TEXT {
            return Err(Error::TextTooLong);
        }
        let now = env.ledger().timestamp();
        if now > expires {
            return Err(Error::ProofExpired);
        }
        let config = Self::config(env.clone());
        let message = Self::claim_message(
            env.clone(),
            payee.clone(),
            isrc.clone(),
            proof.clone(),
            expires,
        );
        env.crypto()
            .ed25519_verify(&config.verifier, &message, &signature);

        let mut song = load_song(&env, &isrc);
        let open = Self::open_claim(env.clone(), isrc.clone());
        let is_newest = expires > song.last_check;
        if is_newest {
            song.last_check = expires;
            save(&env, &Key::Song(isrc.clone()), &song);
        }
        // Repeating the same claim must not restart its clock.
        if let Some(open) = open.as_ref().filter(|open| open.payee == payee) {
            return Ok(open.ready_at);
        }
        // Otherwise an address removed from the page could come back with an old check.
        if !is_newest {
            return Err(Error::OldProof);
        }
        // The page still shows the owner, so whoever is claiming the song is wrong.
        if song.owner == Some(payee.clone()) {
            if open.is_none() {
                return Err(Error::AlreadyOwned);
            }
            env.storage().persistent().remove(&Key::Claim(isrc.clone()));
            ClaimStopped { isrc, owner: payee }.publish(&env);
            return Ok(now);
        }
        // The page shows a new address: newest check wins and the clock restarts.
        // This also applies to an owned song, so a wrong payout can be corrected.
        let ready_at = now + config.wait_secs;
        let claim = Claim {
            payee: payee.clone(),
            proof,
            ready_at,
        };
        save(&env, &Key::Claim(isrc.clone()), &claim);
        keep_alive(&env);
        ClaimOpened {
            isrc,
            payee,
            ready_at,
        }
        .publish(&env);
        Ok(ready_at)
    }

    /// The exact bytes the verifier signs.
    pub fn claim_message(
        env: Env,
        payee: Address,
        isrc: String,
        proof: String,
        expires: u64,
    ) -> Bytes {
        (
            Symbol::new(&env, CLAIM_TAG),
            env.ledger().network_id(),
            env.current_contract_address(),
            payee,
            isrc,
            proof,
            expires,
        )
            .to_xdr(&env)
    }

    /// After the wait, hand the song to the artist and pay out what is there.
    /// Anyone may call this; the money can only go to the claim's payee.
    pub fn finish_claim(env: Env, isrc: String) -> Result<i128, Error> {
        let claim = Self::open_claim(env.clone(), isrc.clone()).ok_or(Error::NoClaim)?;
        if env.ledger().timestamp() < claim.ready_at {
            return Err(Error::StillWaiting);
        }
        let mut song = load_song(&env, &isrc);
        song.owner = Some(claim.payee.clone());
        env.storage().persistent().remove(&Key::Claim(isrc.clone()));
        let vault = open_vault(&env, &isrc, &mut song)?;
        save(&env, &Key::Song(isrc.clone()), &song);

        let token = Self::config(env.clone()).token;
        let amount = send_all(&env, &vault, &token, &claim.payee);
        keep_alive(&env);
        ClaimFinished {
            isrc,
            owner: claim.payee,
            amount,
        }
        .publish(&env);
        Ok(amount)
    }

    /// The song's owner collects anything paid since, in any token. Collecting
    /// stops while someone else has an open claim, until that claim is settled.
    pub fn withdraw(env: Env, isrc: String, token: Address, to: Address) -> Result<i128, Error> {
        let mut song = load_song(&env, &isrc);
        song.owner.clone().ok_or(Error::NotOwned)?.require_auth();
        if Self::open_claim(env.clone(), isrc.clone()).is_some() {
            return Err(Error::Disputed);
        }
        let vault = open_vault(&env, &isrc, &mut song)?;
        let amount = send_all(&env, &vault, &token, &to);
        if amount == 0 {
            return Err(Error::NothingThere);
        }
        Withdrawn { isrc, to, amount }.publish(&env);
        Ok(amount)
    }

    // ---- take back ----

    /// A payer gets their own money back, either because they do not believe an
    /// open claim, or because nobody claimed the song in time.
    pub fn take_back(env: Env, payer: Address, isrc: String) -> Result<i128, Error> {
        payer.require_auth();
        let mut song = load_song(&env, &isrc);
        if song.owner.is_some() {
            return Err(Error::AlreadyOwned);
        }
        let key = Key::Payment(isrc.clone(), payer.clone());
        let payment: Payment = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(Error::NothingThere)?;

        let config = Self::config(env.clone());
        let now = env.ledger().timestamp();
        let claim_is_waiting =
            Self::open_claim(env.clone(), isrc.clone()).is_some_and(|c| now < c.ready_at);
        let unclaimed_too_long = now >= payment.last_paid + config.refund_secs;
        if !claim_is_waiting && !unclaimed_too_long {
            return Err(Error::TooEarly);
        }

        env.storage().persistent().remove(&key);
        song.paid -= payment.amount;
        let vault = open_vault(&env, &isrc, &mut song)?;
        save(&env, &Key::Song(isrc.clone()), &song);
        VaultClient::new(&env, &vault).send(&config.token, &payer, &payment.amount);
        keep_alive(&env);
        TakenBack {
            isrc,
            payer,
            amount: payment.amount,
        }
        .publish(&env);
        Ok(payment.amount)
    }
}

/// Check the ISRC (2 letters, 3 letters or digits, 7 digits) and hash it.
/// Lower case and dashes are rejected so one song can never have two addresses.
fn salt(env: &Env, isrc: &String) -> Result<BytesN<32>, Error> {
    if isrc.len() != 12 {
        return Err(Error::BadIsrc);
    }
    let mut code = [0u8; 12];
    isrc.copy_into_slice(&mut code);
    let ok = code.iter().enumerate().all(|(i, c)| match i {
        0..=1 => c.is_ascii_uppercase(),
        2..=4 => c.is_ascii_uppercase() || c.is_ascii_digit(),
        _ => c.is_ascii_digit(),
    });
    if !ok {
        return Err(Error::BadIsrc);
    }
    let mut input = Bytes::from_slice(env, b"isrc:");
    input.extend_from_array(&code);
    Ok(env.crypto().sha256(&input).to_bytes())
}

fn load_song(env: &Env, isrc: &String) -> Song {
    env.storage()
        .persistent()
        .get(&Key::Song(isrc.clone()))
        .unwrap_or(Song {
            paid: 0,
            sets: Vec::new(env),
            owner: None,
            vault_open: false,
            last_check: 0,
        })
}

/// Deploy the vault at the song's address if it is not there yet.
fn open_vault(env: &Env, isrc: &String, song: &mut Song) -> Result<Address, Error> {
    let deployer = env.deployer().with_current_contract(salt(env, isrc)?);
    if song.vault_open {
        return Ok(deployer.deployed_address());
    }
    song.vault_open = true;
    let config: Config = env.storage().instance().get(&Key::Config).unwrap();
    Ok(deployer.deploy_contract(
        ContractExecutable::Wasm(config.vault_wasm),
        (env.current_contract_address(),),
    ))
}

fn send_all(env: &Env, vault: &Address, token: &Address, to: &Address) -> i128 {
    let amount = token::TokenClient::new(env, token).balance(vault);
    if amount > 0 {
        VaultClient::new(env, vault).send(token, to, &amount);
    }
    amount
}

fn save<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key, value: &V) {
    env.storage().persistent().set(key, value);
    env.storage()
        .persistent()
        .extend_ttl(key, RENEW_BELOW, RENEW_TO);
}

/// Renews the registry's data but not its code. Code costs far more to renew,
/// so `contracts/renew.sh` pays for it instead of an unlucky user.
fn keep_alive(env: &Env) {
    env.deployer().extend_ttl_for_contract_instance(
        env.current_contract_address(),
        RENEW_BELOW,
        RENEW_TO,
    );
}
