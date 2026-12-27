use soroban_sdk::{contracterror, contractevent, contracttype, Address, BytesN, String, Vec};

/// Fixed when the registry is deployed. Nothing can change it later.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Config {
    /// The token sets are paid in (USDC).
    pub token: Address,
    /// Code deployed at each song's address.
    pub vault_wasm: BytesN<32>,
    /// Public key that signs page checks.
    pub verifier: BytesN<32>,
    /// How long a claim waits before it pays out.
    pub wait_secs: u64,
    /// How long until an unclaimed payment can be taken back.
    pub refund_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub isrc: String,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct PaidSet {
    pub payer: Address,
    pub title: String,
    pub total: i128,
    pub paid_at: u64,
    pub lines: Vec<Line>,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Song {
    /// Paid through sets, minus anything taken back.
    pub paid: i128,
    /// Most recent sets that included this song.
    pub sets: Vec<u32>,
    pub owner: Option<Address>,
    pub vault_open: bool,
    /// Expiry of the newest page check used here. Older checks are refused.
    pub last_check: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Claim {
    pub payee: Address,
    pub proof: String,
    pub ready_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Payment {
    pub amount: i128,
    pub last_paid: u64,
}

#[contracttype]
#[derive(Clone)]
pub enum Key {
    Config,
    SetCount,
    Set(u32),
    Song(String),
    Claim(String),
    Payment(String, Address),
}

/// Numbered from 101 because the USDC token uses 1 to 13 for its own errors.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    BadIsrc = 101,
    BadLineCount = 102,
    BadAmount = 103,
    TextTooLong = 104,
    ProofExpired = 105,
    AlreadyOwned = 106,
    NoClaim = 107,
    StillWaiting = 108,
    NotOwned = 109,
    NothingThere = 110,
    TooEarly = 111,
    OldProof = 112,
    Disputed = 113,
}

#[contractevent]
pub struct SongPaid {
    #[topic]
    pub isrc: String,
    #[topic]
    pub set: u32,
    pub amount: i128,
}

#[contractevent]
pub struct ClaimOpened {
    #[topic]
    pub isrc: String,
    pub payee: Address,
    pub ready_at: u64,
}

#[contractevent]
pub struct ClaimStopped {
    #[topic]
    pub isrc: String,
    pub owner: Address,
}

#[contractevent]
pub struct ClaimFinished {
    #[topic]
    pub isrc: String,
    pub owner: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub isrc: String,
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
pub struct TakenBack {
    #[topic]
    pub isrc: String,
    pub payer: Address,
    pub amount: i128,
}
