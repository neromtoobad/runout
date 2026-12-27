#![no_std]
//! A song's vault. It lives at an address computed from the song's ISRC, so
//! people can pay the address long before this code is deployed there.
//! Only the registry that created it can move money out.
use soroban_sdk::{contract, contractimpl, symbol_short, token, Address, Env, Symbol};

/// Ledgers in a day, at one every five seconds.
const DAY: u32 = 17_280;
const REGISTRY: Symbol = symbol_short!("REGISTRY");

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn __constructor(env: Env, registry: Address) {
        env.storage().instance().set(&REGISTRY, &registry);
    }

    pub fn registry(env: Env) -> Address {
        env.storage().instance().get(&REGISTRY).unwrap()
    }

    /// Send `amount` of `token` to `to`. The registry must be the caller.
    pub fn send(env: Env, token: Address, to: Address, amount: i128) {
        Self::registry(env.clone()).require_auth();
        env.storage().instance().extend_ttl(30 * DAY, 120 * DAY);
        token::TokenClient::new(&env, &token).transfer(
            &env.current_contract_address(),
            &to,
            &amount,
        );
    }
}
