use anchor_lang::prelude::*;

// ─── Loan State ─────────────────────────────────────────────────────────────

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq)]
pub enum LoanStatus {
    Active,
    Repaid,
}

#[account]
pub struct Treasury {
    /// Protocol admin authority
    pub authority: Pubkey,
    /// USDC mint address
    pub usdc_mint: Pubkey,
    /// PDA bump seed
    pub bump: u8,
}

#[account]
pub struct LoanAccount {
    /// Farmer's public key
    pub farmer: Pubkey,
    /// Loan amount in USDC base units
    pub amount: u64,
    /// Unix timestamp of disbursement
    pub disbursed_at: i64,
    /// IPFS hash of the proof bundle
    pub ipfs_hash: String,
    /// Loan status (Active or Repaid)
    pub status: LoanStatus,
}

// ─── Insurance State ────────────────────────────────────────────────────────

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq)]
pub enum InsurancePolicyStatus {
    Pending,
    Active,
    Triggered,
    PaidOut,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq)]
pub enum CoverageType {
    Drought,  // 0
    Flood,    // 1
    Both,     // 2
}

/// Insurance Pool account — holds USDC funds reserved for insurance payouts.
/// Seeds: [b"insurance_pool"]
/// Space: 8 (discriminator) + 32 (authority) + 32 (usdc_mint) + 1 (bump) = 73
#[account]
pub struct InsurancePool {
    /// Protocol admin authority (same as Treasury authority)
    pub authority: Pubkey,
    /// USDC mint address
    pub usdc_mint: Pubkey,
    /// PDA bump seed
    pub bump: u8,
}

/// On-chain insurance policy account.
/// Seeds: [b"insurance_policy", farmer_pubkey, policy_id]
/// Space: 8 + 32 + 16 + 8 + 1 + 8 + 8 + 8 + 8 + 1 + 1 = 99
#[account]
pub struct InsurancePolicyAccount {
    /// Farmer's public key
    pub farmer: Pubkey,
    /// Policy UUID bytes (16 bytes, matches database UUID)
    pub policy_id: [u8; 16],
    /// Payout amount in USDC base units
    pub payout_amount: u64,
    /// Coverage type (0=Drought, 1=Flood, 2=Both)
    pub coverage_type: CoverageType,
    /// Drought trigger threshold (scaled by 100 for precision, e.g., 2000 = 20.00mm)
    pub drought_threshold: u64,
    /// Flood trigger threshold (scaled by 100, e.g., 20000 = 200.00mm)
    pub flood_threshold: u64,
    /// Activation Unix timestamp
    pub activated_at: i64,
    /// Expiry Unix timestamp
    pub expires_at: i64,
    /// Policy status
    pub status: InsurancePolicyStatus,
    /// PDA bump seed
    pub bump: u8,
}

// ─── Harvest Tokenization State ─────────────────────────────────────────────

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq)]
pub enum HarvestOfferingStatus {
    Draft,            // 0
    Open,             // 1
    Funded,           // 2
    Closed,           // 3
    Settling,         // 4
    DepositConfirmed, // 5
    Settled,          // 6
    Expired,          // 7
    Cancelled,        // 8
}

/// Harvest Escrow Pool account — protocol-level authority for harvest tokenization.
/// Seeds: [b"harvest_escrow_pool"]
/// Space: 8 (discriminator) + 32 (authority) + 1 (bump) = 41
#[account]
pub struct HarvestEscrowPool {
    /// Protocol admin authority (same as Treasury/InsurancePool authority)
    pub authority: Pubkey,
    /// PDA bump seed
    pub bump: u8,
}

impl HarvestEscrowPool {
    pub const SPACE: usize = 8 + 32 + 1; // discriminator + authority + bump = 41
}

/// On-chain harvest offering account.
/// Seeds: [b"harvest_offering", offering_id_bytes]
/// Space: 8 + 32 + 16 + 8 + 8 + 2 + 8 + 32 + 8 + 1 + 1 = 124
#[account]
pub struct HarvestOfferingAccount {
    /// Farmer's public key
    pub farmer: Pubkey,
    /// Offering UUID bytes (16 bytes, matches database UUID)
    pub offering_id: [u8; 16],
    /// Total token supply minted for this offering
    pub total_token_supply: u64,
    /// Token price in USDC base units (per token)
    pub token_price: u64,
    /// Tokenization percentage (1-50, stored as u16)
    pub tokenization_percentage: u16,
    /// Expected harvest date as Unix timestamp
    pub expected_harvest_date: i64,
    /// SPL token mint address for this offering's harvest tokens
    pub token_mint: Pubkey,
    /// Required farmer deposit in USDC base units (set during settlement creation)
    pub farmer_deposit_required: u64,
    /// Current offering status
    pub status: HarvestOfferingStatus,
    /// PDA bump seed
    pub bump: u8,
}

impl HarvestOfferingAccount {
    pub const SPACE: usize = 8 + 32 + 16 + 8 + 8 + 2 + 8 + 32 + 8 + 1 + 1; // = 124
}
