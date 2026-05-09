use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

pub mod state;
use state::*;

declare_id!("KSETxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx");

/// Minimum loan amount in USDC base units (10 USDC)
const MIN_LOAN_AMOUNT: u64 = 10_000_000;
/// Maximum loan amount in USDC base units (500 USDC)
const MAX_LOAN_AMOUNT: u64 = 500_000_000;

// ─── Harvest Tokenization Constants ─────────────────────────────────────────

/// Maximum single-batch distribution limit in USDC base units (5000 USDC)
const MAX_BATCH_DISTRIBUTION: u64 = 5_000_000_000;

// ─── Insurance Constants ────────────────────────────────────────────────────

/// Minimum payout amount in USDC base units (10 USDC)
const MIN_PAYOUT_AMOUNT: u64 = 10_000_000;
/// Maximum payout amount in USDC base units (500 USDC)
const MAX_PAYOUT_AMOUNT: u64 = 500_000_000;
/// On-chain timestamp validation window (8 hours in seconds)
const TIMESTAMP_VALIDATION_WINDOW: i64 = 28_800;

#[program]
pub mod kisanset {
    use super::*;

    /// Initialize the Treasury PDA and its USDC Associated Token Account.
    /// Can only be called once (enforced by Anchor `init` constraint).
    /// Requires authority signature.
    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        let treasury = &mut ctx.accounts.treasury;
        treasury.authority = ctx.accounts.authority.key();
        treasury.usdc_mint = ctx.accounts.usdc_mint.key();
        treasury.bump = ctx.bumps.treasury;
        Ok(())
    }

    /// Disburse a USDC loan from the Treasury to a farmer's ATA.
    /// Validates amount is within 10–500 USDC range (base units).
    /// Creates an on-chain LoanAccount PDA to record the loan.
    /// Emits a LoanDisbursed event on success.
    pub fn disburse_loan(
        ctx: Context<DisburseLoan>,
        amount: u64,
        ipfs_hash: String,
    ) -> Result<()> {
        // Validate loan amount range
        require!(
            amount >= MIN_LOAN_AMOUNT && amount <= MAX_LOAN_AMOUNT,
            KisanSetError::InvalidLoanAmount
        );

        // Check treasury has sufficient USDC balance
        let treasury_ata = &ctx.accounts.treasury_usdc_ata;
        require!(
            treasury_ata.amount >= amount,
            KisanSetError::InsufficientTreasuryFunds
        );

        // CPI transfer USDC from treasury ATA to farmer ATA
        let treasury_bump = ctx.accounts.treasury.bump;
        let seeds = &[b"treasury".as_ref(), &[treasury_bump]];
        let signer_seeds = &[&seeds[..]];

        let transfer_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.treasury_usdc_ata.to_account_info(),
                to: ctx.accounts.farmer_usdc_ata.to_account_info(),
                authority: ctx.accounts.treasury.to_account_info(),
            },
            signer_seeds,
        );
        token::transfer(transfer_ctx, amount)?;

        // Initialize the loan account
        let loan_account = &mut ctx.accounts.loan_account;
        loan_account.farmer = ctx.accounts.farmer.key();
        loan_account.amount = amount;
        loan_account.disbursed_at = Clock::get()?.unix_timestamp;
        loan_account.ipfs_hash = ipfs_hash;
        loan_account.status = LoanStatus::Active;

        // Emit event
        emit!(LoanDisbursed {
            farmer: ctx.accounts.farmer.key(),
            amount,
            tx_signature: String::new(),
        });

        Ok(())
    }

    /// Mark a loan as repaid.
    /// Requires authority signature.
    /// Validates farmer pubkey matches the loan account's farmer field.
    /// Validates loan status is Active.
    pub fn mark_repaid(ctx: Context<MarkRepaid>) -> Result<()> {
        let loan_account = &mut ctx.accounts.loan_account;

        // Validate farmer pubkey matches
        require!(
            loan_account.farmer == ctx.accounts.farmer.key(),
            KisanSetError::FarmerMismatch
        );

        // Validate loan is Active
        require!(
            loan_account.status == LoanStatus::Active,
            KisanSetError::LoanNotActive
        );

        // Update status to Repaid
        loan_account.status = LoanStatus::Repaid;

        Ok(())
    }

    // ─── Insurance Instructions ─────────────────────────────────────────

    /// Initialize the Insurance Pool PDA and its USDC Associated Token Account.
    /// Callable once by the protocol authority.
    pub fn initialize_insurance_pool(ctx: Context<InitializeInsurancePool>) -> Result<()> {
        let pool = &mut ctx.accounts.insurance_pool;
        pool.authority = ctx.accounts.authority.key();
        pool.usdc_mint = ctx.accounts.usdc_mint.key();
        pool.bump = ctx.bumps.insurance_pool;
        Ok(())
    }

    /// Create an on-chain InsurancePolicyAccount PDA.
    /// Seeds: [b"insurance_policy", farmer_pubkey, policy_id]
    pub fn create_policy(
        ctx: Context<CreatePolicy>,
        policy_id: [u8; 16],
        payout_amount: u64,
        coverage_type: CoverageType,
        drought_threshold: u64,
        flood_threshold: u64,
        _coverage_days: u32,
    ) -> Result<()> {
        require!(
            payout_amount >= MIN_PAYOUT_AMOUNT && payout_amount <= MAX_PAYOUT_AMOUNT,
            InsuranceError::InvalidPayoutAmount
        );

        let policy = &mut ctx.accounts.policy_account;
        policy.farmer = ctx.accounts.farmer.key();
        policy.policy_id = policy_id;
        policy.payout_amount = payout_amount;
        policy.coverage_type = coverage_type;
        policy.drought_threshold = drought_threshold;
        policy.flood_threshold = flood_threshold;
        policy.activated_at = 0;
        policy.expires_at = 0;
        policy.status = InsurancePolicyStatus::Pending;
        policy.bump = ctx.bumps.policy_account;

        emit!(InsurancePolicyCreated {
            farmer: ctx.accounts.farmer.key(),
            policy_id,
            payout_amount,
        });

        Ok(())
    }

    /// Pay premium: transfers USDC from source_ata to Insurance Pool ATA.
    /// Updates on-chain policy status to Active and sets timestamps.
    pub fn pay_premium(
        ctx: Context<PayPremium>,
        premium_amount: u64,
        coverage_days: u32,
    ) -> Result<()> {
        let policy = &mut ctx.accounts.policy_account;
        require!(
            policy.status == InsurancePolicyStatus::Pending,
            InsuranceError::PolicyNotPending
        );

        // CPI transfer premium from source_ata to insurance pool ATA
        let transfer_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.source_ata.to_account_info(),
                to: ctx.accounts.insurance_pool_usdc_ata.to_account_info(),
                authority: ctx.accounts.payer.to_account_info(),
            },
        );
        token::transfer(transfer_ctx, premium_amount)?;

        let clock = Clock::get()?;
        policy.activated_at = clock.unix_timestamp;
        policy.expires_at = clock.unix_timestamp + (coverage_days as i64 * 86400);
        policy.status = InsurancePolicyStatus::Active;

        emit!(PremiumPaid {
            farmer: policy.farmer,
            policy_id: policy.policy_id,
            premium_amount,
        });

        Ok(())
    }

    /// Trigger payout: validates weather data and transfers USDC to farmer.
    /// Must be signed by the trusted oracle authority.
    /// On-chain replay protection: validates policy status == Active.
    pub fn trigger_payout(
        ctx: Context<TriggerPayout>,
        metric_type: u8,
        cumulative_value: u64,
        _observation_window_hours: u32,
        observation_timestamp: i64,
    ) -> Result<()> {
        let policy = &mut ctx.accounts.policy_account;
        let clock = Clock::get()?;

        // Validate policy is Active (replay protection)
        require!(
            policy.status == InsurancePolicyStatus::Active,
            InsuranceError::PolicyNotActive
        );

        // Validate farmer pubkey matches
        require!(
            policy.farmer == ctx.accounts.farmer.key(),
            InsuranceError::InsuranceFarmerMismatch
        );

        // Validate timestamp freshness (8-hour window)
        require!(
            clock.unix_timestamp - observation_timestamp <= TIMESTAMP_VALIDATION_WINDOW,
            InsuranceError::StaleWeatherData
        );

        // Validate trigger condition based on coverage type
        let triggered = match policy.coverage_type {
            CoverageType::Drought => {
                metric_type == 0 && cumulative_value < policy.drought_threshold
            }
            CoverageType::Flood => {
                metric_type == 0 && cumulative_value > policy.flood_threshold
            }
            CoverageType::Both => {
                (metric_type == 0 && cumulative_value < policy.drought_threshold)
                    || (metric_type == 0 && cumulative_value > policy.flood_threshold)
            }
        };
        require!(triggered, InsuranceError::TriggerConditionNotMet);

        // Check insurance pool has sufficient balance
        require!(
            ctx.accounts.insurance_pool_usdc_ata.amount >= policy.payout_amount,
            InsuranceError::InsufficientInsurancePoolFunds
        );

        // CPI transfer payout from insurance pool to farmer ATA
        let pool_bump = ctx.accounts.insurance_pool.bump;
        let seeds = &[b"insurance_pool".as_ref(), &[pool_bump]];
        let signer_seeds = &[&seeds[..]];

        let transfer_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.insurance_pool_usdc_ata.to_account_info(),
                to: ctx.accounts.farmer_usdc_ata.to_account_info(),
                authority: ctx.accounts.insurance_pool.to_account_info(),
            },
            signer_seeds,
        );
        token::transfer(transfer_ctx, policy.payout_amount)?;

        // Update status to PaidOut (prevents replay within same instruction)
        policy.status = InsurancePolicyStatus::PaidOut;

        emit!(PayoutTriggered {
            farmer: policy.farmer,
            policy_id: policy.policy_id,
            payout_amount: policy.payout_amount,
            metric_type,
            cumulative_value,
        });

        Ok(())
    }

    // ─── Harvest Tokenization Instructions ──────────────────────────────

    /// Initialize the HarvestEscrowPool PDA and its USDC Associated Token Account.
    /// Callable once by the protocol authority.
    pub fn initialize_harvest_pool(ctx: Context<InitializeHarvestPool>) -> Result<()> {
        let pool = &mut ctx.accounts.harvest_escrow_pool;
        pool.authority = ctx.accounts.authority.key();
        pool.bump = ctx.bumps.harvest_escrow_pool;
        Ok(())
    }

    /// Create a harvest offering on-chain.
    /// Atomically: creates HarvestOfferingAccount PDA, SPL token mint,
    /// vault ATA, mints tokens, creates escrow PDA + USDC ATA.
    pub fn create_harvest_offering(
        ctx: Context<CreateHarvestOffering>,
        offering_id: [u8; 16],
        total_token_supply: u64,
        token_price: u64,
        tokenization_percentage: u16,
        expected_harvest_date: i64,
    ) -> Result<()> {
        require!(
            tokenization_percentage >= 1 && tokenization_percentage <= 50,
            HarvestError::InvalidTokenizationPercentage
        );

        let offering = &mut ctx.accounts.offering_account;
        offering.farmer = ctx.accounts.farmer.key();
        offering.offering_id = offering_id;
        offering.total_token_supply = total_token_supply;
        offering.token_price = token_price;
        offering.tokenization_percentage = tokenization_percentage;
        offering.expected_harvest_date = expected_harvest_date;
        offering.token_mint = ctx.accounts.token_mint.key();
        offering.farmer_deposit_required = 0;
        offering.status = HarvestOfferingStatus::Open;
        offering.bump = ctx.bumps.offering_account;

        // Mint total_token_supply tokens to vault ATA
        let offering_seeds = &[
            b"harvest_offering".as_ref(),
            &offering_id[..],
            &[offering.bump],
        ];
        let signer_seeds = &[&offering_seeds[..]];

        let mint_to_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            token::MintTo {
                mint: ctx.accounts.token_mint.to_account_info(),
                to: ctx.accounts.vault_ata.to_account_info(),
                authority: offering.to_account_info(),
            },
            signer_seeds,
        );
        token::mint_to(mint_to_ctx, total_token_supply)?;

        emit!(OfferingCreated {
            farmer: ctx.accounts.farmer.key(),
            offering_id,
            total_token_supply,
            token_price,
        });

        Ok(())
    }

    /// Purchase tokens: transfer USDC to escrow, transfer tokens to investor.
    /// Requires investor signature for USDC transfer.
    pub fn purchase_tokens(
        ctx: Context<PurchaseTokens>,
        token_quantity: u64,
        total_cost: u64,
    ) -> Result<()> {
        let offering = &ctx.accounts.offering_account;

        // Validate offering status is Open or Funded
        require!(
            offering.status == HarvestOfferingStatus::Open
                || offering.status == HarvestOfferingStatus::Funded,
            HarvestError::InvalidOfferingStatus
        );

        // Validate purchase amount matches token_quantity × token_price
        require!(
            total_cost == token_quantity * offering.token_price,
            HarvestError::PriceMismatch
        );

        // CPI: transfer USDC from investor ATA to escrow USDC ATA
        let transfer_usdc_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.investor_usdc_ata.to_account_info(),
                to: ctx.accounts.escrow_usdc_ata.to_account_info(),
                authority: ctx.accounts.investor.to_account_info(),
            },
        );
        token::transfer(transfer_usdc_ctx, total_cost)?;

        // CPI: transfer tokens from vault ATA to investor token ATA
        let offering_seeds = &[
            b"harvest_offering".as_ref(),
            &offering.offering_id[..],
            &[offering.bump],
        ];
        let signer_seeds = &[&offering_seeds[..]];

        let transfer_tokens_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.vault_ata.to_account_info(),
                to: ctx.accounts.investor_token_ata.to_account_info(),
                authority: ctx.accounts.offering_account.to_account_info(),
            },
            signer_seeds,
        );
        token::transfer(transfer_tokens_ctx, token_quantity)?;

        emit!(TokensPurchased {
            offering_id: offering.offering_id,
            investor: ctx.accounts.investor.key(),
            token_quantity,
            total_cost,
        });

        Ok(())
    }

    /// Deposit settlement funds from farmer to escrow.
    /// Requires farmer signature. Updates status to DepositConfirmed.
    pub fn deposit_settlement_funds(
        ctx: Context<DepositSettlementFunds>,
        deposit_amount: u64,
    ) -> Result<()> {
        let offering = &mut ctx.accounts.offering_account;

        require!(
            offering.status == HarvestOfferingStatus::Settling,
            HarvestError::InvalidOfferingStatus
        );

        require!(
            deposit_amount == offering.farmer_deposit_required,
            HarvestError::InsufficientDepositAmount
        );

        // Validate farmer identity
        require!(
            ctx.accounts.farmer.key() == offering.farmer,
            HarvestError::FarmerMismatch
        );

        // CPI: transfer USDC from farmer ATA to escrow USDC ATA
        let transfer_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.farmer_usdc_ata.to_account_info(),
                to: ctx.accounts.escrow_usdc_ata.to_account_info(),
                authority: ctx.accounts.farmer.to_account_info(),
            },
        );
        token::transfer(transfer_ctx, deposit_amount)?;

        offering.status = HarvestOfferingStatus::DepositConfirmed;

        emit!(SettlementDeposited {
            offering_id: offering.offering_id,
            farmer: offering.farmer,
            deposit_amount,
        });

        Ok(())
    }

    /// Settle offering: distribute profits to investors in batches.
    /// Final batch includes platform fee transfer and remaining escrow to farmer.
    pub fn settle_offering(
        ctx: Context<SettleOffering>,
        batch_index: u32,
        total_batches: u32,
        investor_shares: Vec<u64>,
        platform_fee: u64,
        total_tokens_purchased: u64,
    ) -> Result<()> {
        let offering = &mut ctx.accounts.offering_account;

        // CRITICAL: Only DepositConfirmed — no OR branch with Settled
        require!(
            offering.status == HarvestOfferingStatus::DepositConfirmed,
            HarvestError::InvalidOfferingStatus
        );

        // Validate farmer_usdc_ata owner matches offering.farmer
        require!(
            ctx.accounts.farmer_usdc_ata.owner == offering.farmer,
            HarvestError::FarmerMismatch
        );

        // Batch 0 only: escrow balance precondition + vault cross-validation
        if batch_index == 0 {
            let expected_min_balance = total_tokens_purchased * offering.token_price
                + offering.farmer_deposit_required;
            let escrow_balance = ctx.accounts.escrow_usdc_ata.amount;
            require!(
                escrow_balance >= expected_min_balance,
                HarvestError::InsufficientDepositAmount
            );

            // Cross-validate total_tokens_purchased against vault balance
            let vault_balance = ctx.accounts.vault_ata.amount;
            require!(
                total_tokens_purchased == offering.total_token_supply - vault_balance,
                HarvestError::InvalidTokensPurchased
            );
        }

        // Enforce max single-batch distribution limit
        let batch_total: u64 = investor_shares.iter().sum();
        require!(
            batch_total <= MAX_BATCH_DISTRIBUTION,
            HarvestError::BatchDistributionExceeded
        );

        // Transfer investor shares from escrow to investor ATAs
        // (CPI transfers for each investor in this batch)
        // Note: remaining_accounts contains investor USDC ATAs in order
        let escrow_seeds = &[
            b"harvest_escrow".as_ref(),
            &offering.offering_id[..],
            &[ctx.bumps.escrow_pda],
        ];
        let signer_seeds = &[&escrow_seeds[..]];

        for (i, &share) in investor_shares.iter().enumerate() {
            if share == 0 {
                continue;
            }
            let investor_ata = &ctx.remaining_accounts[i];
            let transfer_ctx = CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.escrow_usdc_ata.to_account_info(),
                    to: investor_ata.to_account_info(),
                    authority: ctx.accounts.escrow_pda.to_account_info(),
                },
                signer_seeds,
            );
            token::transfer(transfer_ctx, share)?;
        }

        // Final batch only: transfer platform fee + remaining balance to farmer
        if batch_index == total_batches - 1 {
            // CPI: transfer platform_fee from escrow to Treasury_PDA USDC ATA
            if platform_fee > 0 {
                let fee_transfer_ctx = CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.escrow_usdc_ata.to_account_info(),
                        to: ctx.accounts.treasury_usdc_ata.to_account_info(),
                        authority: ctx.accounts.escrow_pda.to_account_info(),
                    },
                    signer_seeds,
                );
                token::transfer(fee_transfer_ctx, platform_fee)?;
            }

            // CPI: transfer ALL remaining escrow balance to farmer USDC ATA
            // Reload escrow balance after investor + fee transfers
            ctx.accounts.escrow_usdc_ata.reload()?;
            let remaining = ctx.accounts.escrow_usdc_ata.amount;
            if remaining > 0 {
                let farmer_transfer_ctx = CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.escrow_usdc_ata.to_account_info(),
                        to: ctx.accounts.farmer_usdc_ata.to_account_info(),
                        authority: ctx.accounts.escrow_pda.to_account_info(),
                    },
                    signer_seeds,
                );
                token::transfer(farmer_transfer_ctx, remaining)?;
            }

            offering.status = HarvestOfferingStatus::Settled;
        }

        emit!(ProfitDistributed {
            offering_id: offering.offering_id,
            batch_index,
            total_batches,
            batch_total,
        });

        Ok(())
    }

    /// Refund investors: return original purchase amounts from escrow.
    /// rejection_mode: true skips expiry check, validates Settling/DepositConfirmed status.
    pub fn refund_investors(
        ctx: Context<RefundInvestors>,
        batch_index: u32,
        total_batches: u32,
        refund_amounts: Vec<u64>,
        rejection_mode: bool,
    ) -> Result<()> {
        let offering = &mut ctx.accounts.offering_account;
        let clock = Clock::get()?;

        if rejection_mode {
            require!(
                offering.status == HarvestOfferingStatus::Settling
                    || offering.status == HarvestOfferingStatus::DepositConfirmed,
                HarvestError::InvalidOfferingStatus
            );
        } else {
            // Standard expiry: expected_harvest_date + 30 days < current time
            let expiry_deadline = offering.expected_harvest_date + (30 * 86400);
            require!(
                clock.unix_timestamp > expiry_deadline,
                HarvestError::OfferingNotExpired
            );
        }

        // Transfer refund amounts from escrow to investor ATAs
        let escrow_seeds = &[
            b"harvest_escrow".as_ref(),
            &offering.offering_id[..],
            &[ctx.bumps.escrow_pda],
        ];
        let signer_seeds = &[&escrow_seeds[..]];

        for (i, &amount) in refund_amounts.iter().enumerate() {
            if amount == 0 {
                continue;
            }
            let investor_ata = &ctx.remaining_accounts[i];
            let transfer_ctx = CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.escrow_usdc_ata.to_account_info(),
                    to: investor_ata.to_account_info(),
                    authority: ctx.accounts.escrow_pda.to_account_info(),
                },
                signer_seeds,
            );
            token::transfer(transfer_ctx, amount)?;
        }

        // Final batch: update status
        if batch_index == total_batches - 1 {
            offering.status = HarvestOfferingStatus::Expired;
        }

        emit!(InvestorsRefunded {
            offering_id: offering.offering_id,
            batch_index,
            total_batches,
            rejection_mode,
        });

        Ok(())
    }

    /// Close a harvest offering with zero purchases.
    /// Burns tokens, closes PDA accounts, returns rent.
    pub fn close_harvest_offering(
        ctx: Context<CloseHarvestOffering>,
    ) -> Result<()> {
        let offering = &ctx.accounts.offering_account;

        require!(
            offering.status == HarvestOfferingStatus::Open,
            HarvestError::InvalidOfferingStatus
        );

        // Validate vault holds full token supply (zero purchases)
        let vault_balance = ctx.accounts.vault_ata.amount;
        require!(
            vault_balance == offering.total_token_supply,
            HarvestError::NonZeroPurchases
        );

        // Burn all tokens from vault
        let offering_seeds = &[
            b"harvest_offering".as_ref(),
            &offering.offering_id[..],
            &[offering.bump],
        ];
        let signer_seeds = &[&offering_seeds[..]];

        let burn_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            token::Burn {
                mint: ctx.accounts.token_mint.to_account_info(),
                from: ctx.accounts.vault_ata.to_account_info(),
                authority: ctx.accounts.offering_account.to_account_info(),
            },
            signer_seeds,
        );
        token::burn(burn_ctx, vault_balance)?;

        // Close vault ATA (return rent to authority)
        let close_vault_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            token::CloseAccount {
                account: ctx.accounts.vault_ata.to_account_info(),
                destination: ctx.accounts.authority.to_account_info(),
                authority: ctx.accounts.offering_account.to_account_info(),
            },
            signer_seeds,
        );
        token::close_account(close_vault_ctx)?;

        // Close escrow USDC ATA (return rent to authority)
        let escrow_seeds = &[
            b"harvest_escrow".as_ref(),
            &offering.offering_id[..],
            &[ctx.bumps.escrow_pda],
        ];
        let escrow_signer_seeds = &[&escrow_seeds[..]];

        let close_escrow_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            token::CloseAccount {
                account: ctx.accounts.escrow_usdc_ata.to_account_info(),
                destination: ctx.accounts.authority.to_account_info(),
                authority: ctx.accounts.escrow_pda.to_account_info(),
            },
            escrow_signer_seeds,
        );
        token::close_account(close_escrow_ctx)?;

        emit!(OfferingClosed {
            offering_id: offering.offering_id,
            close_type: String::from("cancel"),
        });

        Ok(())
    }

    /// Close offering for new purchases (manual close by farmer).
    /// Updates on-chain status to Closed. Does NOT close accounts.
    pub fn close_offering_for_purchases(
        ctx: Context<CloseOfferingForPurchases>,
    ) -> Result<()> {
        let offering = &mut ctx.accounts.offering_account;

        require!(
            offering.status == HarvestOfferingStatus::Open
                || offering.status == HarvestOfferingStatus::Funded,
            HarvestError::InvalidOfferingStatus
        );

        let _previous_status = offering.status.clone();
        offering.status = HarvestOfferingStatus::Closed;

        emit!(OfferingClosed {
            offering_id: offering.offering_id,
            close_type: String::from("close_for_purchases"),
        });

        Ok(())
    }
}

// ─── Instruction Account Contexts ───────────────────────────────────────────

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + 32 + 32 + 1, // discriminator + authority + usdc_mint + bump
        seeds = [b"treasury"],
        bump,
    )]
    pub treasury: Account<'info, Treasury>,

    /// The treasury's USDC Associated Token Account, created via init_if_needed.
    #[account(
        init,
        payer = authority,
        associated_token::mint = usdc_mint,
        associated_token::authority = treasury,
    )]
    pub treasury_usdc_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
#[instruction(amount: u64, ipfs_hash: String)]
pub struct DisburseLoan<'info> {
    #[account(
        mut,
        seeds = [b"treasury"],
        bump = treasury.bump,
    )]
    pub treasury: Account<'info, Treasury>,

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = treasury,
    )]
    pub treasury_usdc_ata: Account<'info, TokenAccount>,

    /// CHECK: The farmer's wallet public key. Not a signer — the authority signs on behalf.
    pub farmer: AccountInfo<'info>,

    #[account(
        init_if_needed,
        payer = authority,
        associated_token::mint = usdc_mint,
        associated_token::authority = farmer,
    )]
    pub farmer_usdc_ata: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = authority,
        space = 8 + 32 + 8 + 8 + (4 + ipfs_hash.len()) + 1 + 1, // discriminator + farmer + amount + disbursed_at + ipfs_hash (4-byte len prefix + data) + status + padding
        seeds = [
            b"loan",
            farmer.key().as_ref(),
            &solana_program::hash::hash(ipfs_hash.as_bytes()).to_bytes()[..32],
        ],
        bump,
    )]
    pub loan_account: Account<'info, LoanAccount>,

    pub usdc_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = authority.key() == treasury.authority @ KisanSetError::FarmerMismatch
    )]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct MarkRepaid<'info> {
    #[account(
        seeds = [b"treasury"],
        bump = treasury.bump,
    )]
    pub treasury: Account<'info, Treasury>,

    #[account(mut)]
    pub loan_account: Account<'info, LoanAccount>,

    /// CHECK: The farmer's wallet public key, used for validation against loan_account.farmer.
    pub farmer: AccountInfo<'info>,

    #[account(
        constraint = authority.key() == treasury.authority @ KisanSetError::FarmerMismatch
    )]
    pub authority: Signer<'info>,
}

// ─── Insurance Account Contexts ─────────────────────────────────────────────

#[derive(Accounts)]
pub struct InitializeInsurancePool<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + 32 + 32 + 1,
        seeds = [b"insurance_pool"],
        bump,
    )]
    pub insurance_pool: Account<'info, InsurancePool>,

    #[account(
        init,
        payer = authority,
        associated_token::mint = usdc_mint,
        associated_token::authority = insurance_pool,
    )]
    pub insurance_pool_usdc_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
#[instruction(policy_id: [u8; 16])]
pub struct CreatePolicy<'info> {
    #[account(
        seeds = [b"insurance_pool"],
        bump = insurance_pool.bump,
    )]
    pub insurance_pool: Account<'info, InsurancePool>,

    #[account(
        init,
        payer = payer,
        space = 8 + 32 + 16 + 8 + 1 + 8 + 8 + 8 + 8 + 1 + 1,
        seeds = [b"insurance_policy", farmer.key().as_ref(), &policy_id],
        bump,
    )]
    pub policy_account: Account<'info, InsurancePolicyAccount>,

    /// CHECK: The farmer's wallet public key.
    pub farmer: AccountInfo<'info>,

    #[account(mut)]
    pub payer: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PayPremium<'info> {
    #[account(
        seeds = [b"insurance_pool"],
        bump = insurance_pool.bump,
    )]
    pub insurance_pool: Account<'info, InsurancePool>,

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = insurance_pool,
    )]
    pub insurance_pool_usdc_ata: Account<'info, TokenAccount>,

    #[account(mut)]
    pub policy_account: Account<'info, InsurancePolicyAccount>,

    /// The USDC source ATA (farmer's ATA for standalone, treasury ATA for loan-linked)
    #[account(mut)]
    pub source_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    /// The signer who authorizes the transfer (farmer for standalone, authority for loan-linked)
    #[account(mut)]
    pub payer: Signer<'info>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct TriggerPayout<'info> {
    #[account(
        mut,
        seeds = [b"insurance_pool"],
        bump = insurance_pool.bump,
    )]
    pub insurance_pool: Account<'info, InsurancePool>,

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = insurance_pool,
    )]
    pub insurance_pool_usdc_ata: Account<'info, TokenAccount>,

    #[account(mut)]
    pub policy_account: Account<'info, InsurancePolicyAccount>,

    /// CHECK: The farmer's wallet public key, validated against policy_account.farmer
    pub farmer: AccountInfo<'info>,

    #[account(
        init_if_needed,
        payer = authority,
        associated_token::mint = usdc_mint,
        associated_token::authority = farmer,
    )]
    pub farmer_usdc_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    /// Must be the trusted oracle authority stored in insurance_pool.authority
    #[account(
        mut,
        constraint = authority.key() == insurance_pool.authority @ InsuranceError::InsuranceFarmerMismatch
    )]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

// ─── Harvest Tokenization Account Contexts ──────────────────────────────────

#[derive(Accounts)]
pub struct InitializeHarvestPool<'info> {
    #[account(
        init,
        payer = authority,
        space = HarvestEscrowPool::SPACE,
        seeds = [b"harvest_escrow_pool"],
        bump,
    )]
    pub harvest_escrow_pool: Account<'info, HarvestEscrowPool>,

    #[account(
        init,
        payer = authority,
        associated_token::mint = usdc_mint,
        associated_token::authority = harvest_escrow_pool,
    )]
    pub harvest_escrow_pool_usdc_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
#[instruction(offering_id: [u8; 16], total_token_supply: u64)]
pub struct CreateHarvestOffering<'info> {
    #[account(
        seeds = [b"harvest_escrow_pool"],
        bump = harvest_escrow_pool.bump,
    )]
    pub harvest_escrow_pool: Account<'info, HarvestEscrowPool>,

    #[account(
        init,
        payer = authority,
        space = HarvestOfferingAccount::SPACE,
        seeds = [b"harvest_offering", &offering_id],
        bump,
    )]
    pub offering_account: Account<'info, HarvestOfferingAccount>,

    /// The SPL token mint for this offering's harvest tokens (0 decimals).
    /// Mint authority is the offering_account PDA.
    #[account(
        init,
        payer = authority,
        mint::decimals = 0,
        mint::authority = offering_account,
    )]
    pub token_mint: Account<'info, Mint>,

    /// Token vault ATA owned by the offering_account PDA.
    #[account(
        init,
        payer = authority,
        associated_token::mint = token_mint,
        associated_token::authority = offering_account,
    )]
    pub vault_ata: Account<'info, TokenAccount>,

    /// Harvest escrow PDA for this offering (holds investor USDC).
    /// CHECK: This is a PDA used as authority for the escrow USDC ATA.
    #[account(
        seeds = [b"harvest_escrow", &offering_id],
        bump,
    )]
    pub escrow_pda: SystemAccount<'info>,

    /// Escrow USDC ATA owned by the escrow_pda.
    #[account(
        init,
        payer = authority,
        associated_token::mint = usdc_mint,
        associated_token::authority = escrow_pda,
    )]
    pub escrow_usdc_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    /// CHECK: The farmer's wallet public key. Not a signer — the authority signs on behalf.
    pub farmer: AccountInfo<'info>,

    #[account(
        mut,
        constraint = authority.key() == harvest_escrow_pool.authority @ HarvestError::FarmerMismatch
    )]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct PurchaseTokens<'info> {
    #[account(
        mut,
        seeds = [b"harvest_offering", &offering_account.offering_id],
        bump = offering_account.bump,
    )]
    pub offering_account: Account<'info, HarvestOfferingAccount>,

    /// Token vault ATA owned by the offering_account PDA.
    #[account(
        mut,
        associated_token::mint = token_mint,
        associated_token::authority = offering_account,
    )]
    pub vault_ata: Account<'info, TokenAccount>,

    /// Escrow PDA for this offering.
    /// CHECK: PDA used as authority for escrow USDC ATA.
    #[account(
        seeds = [b"harvest_escrow", &offering_account.offering_id],
        bump,
    )]
    pub escrow_pda: SystemAccount<'info>,

    /// Escrow USDC ATA.
    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = escrow_pda,
    )]
    pub escrow_usdc_ata: Account<'info, TokenAccount>,

    /// Investor's USDC ATA (source of USDC payment).
    #[account(
        mut,
        constraint = investor_usdc_ata.owner == investor.key(),
    )]
    pub investor_usdc_ata: Account<'info, TokenAccount>,

    /// Investor's harvest token ATA (receives tokens).
    #[account(
        init_if_needed,
        payer = investor,
        associated_token::mint = token_mint,
        associated_token::authority = investor,
    )]
    pub investor_token_ata: Account<'info, TokenAccount>,

    pub token_mint: Account<'info, Mint>,
    pub usdc_mint: Account<'info, Mint>,

    #[account(mut)]
    pub investor: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct DepositSettlementFunds<'info> {
    #[account(
        mut,
        seeds = [b"harvest_offering", &offering_account.offering_id],
        bump = offering_account.bump,
    )]
    pub offering_account: Account<'info, HarvestOfferingAccount>,

    /// Escrow PDA for this offering.
    /// CHECK: PDA used as authority for escrow USDC ATA.
    #[account(
        seeds = [b"harvest_escrow", &offering_account.offering_id],
        bump,
    )]
    pub escrow_pda: SystemAccount<'info>,

    /// Escrow USDC ATA.
    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = escrow_pda,
    )]
    pub escrow_usdc_ata: Account<'info, TokenAccount>,

    /// Farmer's USDC ATA (source of deposit).
    #[account(
        mut,
        constraint = farmer_usdc_ata.owner == farmer.key(),
    )]
    pub farmer_usdc_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    #[account(mut)]
    pub farmer: Signer<'info>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SettleOffering<'info> {
    #[account(
        seeds = [b"treasury"],
        bump = treasury.bump,
    )]
    pub treasury: Account<'info, Treasury>,

    /// Treasury USDC ATA (receives platform fee).
    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = treasury,
    )]
    pub treasury_usdc_ata: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [b"harvest_offering", &offering_account.offering_id],
        bump = offering_account.bump,
    )]
    pub offering_account: Account<'info, HarvestOfferingAccount>,

    /// Token vault ATA (for cross-validation on batch 0).
    #[account(
        associated_token::mint = token_mint,
        associated_token::authority = offering_account,
    )]
    pub vault_ata: Account<'info, TokenAccount>,

    /// Escrow PDA for this offering.
    /// CHECK: PDA used as authority for escrow USDC ATA.
    #[account(
        seeds = [b"harvest_escrow", &offering_account.offering_id],
        bump,
    )]
    pub escrow_pda: SystemAccount<'info>,

    /// Escrow USDC ATA.
    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = escrow_pda,
    )]
    pub escrow_usdc_ata: Account<'info, TokenAccount>,

    /// Farmer's USDC ATA (receives remaining escrow on final batch).
    #[account(mut)]
    pub farmer_usdc_ata: Account<'info, TokenAccount>,

    pub token_mint: Account<'info, Mint>,
    pub usdc_mint: Account<'info, Mint>,

    #[account(
        constraint = authority.key() == treasury.authority @ HarvestError::FarmerMismatch
    )]
    pub authority: Signer<'info>,

    pub token_program: Program<'info, Token>,
    // remaining_accounts: investor USDC ATAs in order matching investor_shares
}

#[derive(Accounts)]
pub struct RefundInvestors<'info> {
    #[account(
        mut,
        seeds = [b"harvest_offering", &offering_account.offering_id],
        bump = offering_account.bump,
    )]
    pub offering_account: Account<'info, HarvestOfferingAccount>,

    /// Escrow PDA for this offering.
    /// CHECK: PDA used as authority for escrow USDC ATA.
    #[account(
        seeds = [b"harvest_escrow", &offering_account.offering_id],
        bump,
    )]
    pub escrow_pda: SystemAccount<'info>,

    /// Escrow USDC ATA.
    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = escrow_pda,
    )]
    pub escrow_usdc_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    #[account(
        seeds = [b"treasury"],
        bump = treasury.bump,
    )]
    pub treasury: Account<'info, Treasury>,

    #[account(
        constraint = authority.key() == treasury.authority @ HarvestError::FarmerMismatch
    )]
    pub authority: Signer<'info>,

    pub token_program: Program<'info, Token>,
    // remaining_accounts: investor USDC ATAs in order matching refund_amounts
}

#[derive(Accounts)]
pub struct CloseHarvestOffering<'info> {
    #[account(
        mut,
        seeds = [b"harvest_offering", &offering_account.offering_id],
        bump = offering_account.bump,
        close = authority,
    )]
    pub offering_account: Account<'info, HarvestOfferingAccount>,

    /// Token mint for this offering.
    #[account(mut)]
    pub token_mint: Account<'info, Mint>,

    /// Token vault ATA.
    #[account(
        mut,
        associated_token::mint = token_mint,
        associated_token::authority = offering_account,
    )]
    pub vault_ata: Account<'info, TokenAccount>,

    /// Escrow PDA for this offering.
    /// CHECK: PDA used as authority for escrow USDC ATA.
    #[account(
        seeds = [b"harvest_escrow", &offering_account.offering_id],
        bump,
    )]
    pub escrow_pda: SystemAccount<'info>,

    /// Escrow USDC ATA.
    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = escrow_pda,
    )]
    pub escrow_usdc_ata: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    #[account(
        seeds = [b"treasury"],
        bump = treasury.bump,
    )]
    pub treasury: Account<'info, Treasury>,

    #[account(
        mut,
        constraint = authority.key() == treasury.authority @ HarvestError::FarmerMismatch
    )]
    pub authority: Signer<'info>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CloseOfferingForPurchases<'info> {
    #[account(
        mut,
        seeds = [b"harvest_offering", &offering_account.offering_id],
        bump = offering_account.bump,
    )]
    pub offering_account: Account<'info, HarvestOfferingAccount>,

    #[account(
        seeds = [b"treasury"],
        bump = treasury.bump,
    )]
    pub treasury: Account<'info, Treasury>,

    #[account(
        constraint = authority.key() == treasury.authority @ HarvestError::FarmerMismatch
    )]
    pub authority: Signer<'info>,
}

// ─── Error Codes ────────────────────────────────────────────────────────────

#[error_code]
pub enum KisanSetError {
    #[msg("Loan amount must be between 10 and 500 USDC")]
    InvalidLoanAmount,
    #[msg("Insufficient treasury funds")]
    InsufficientTreasuryFunds,
    #[msg("Farmer public key mismatch")]
    FarmerMismatch,
    #[msg("Loan is not in Active status")]
    LoanNotActive,
}

#[error_code]
pub enum InsuranceError {
    #[msg("Payout amount must be between 10 and 500 USDC")]
    InvalidPayoutAmount,
    #[msg("Policy is not in Pending status")]
    PolicyNotPending,
    #[msg("Policy is not in Active status")]
    PolicyNotActive,
    #[msg("Weather data is too stale (older than 8 hours)")]
    StaleWeatherData,
    #[msg("Trigger condition not met")]
    TriggerConditionNotMet,
    #[msg("Insufficient insurance pool funds")]
    InsufficientInsurancePoolFunds,
    #[msg("Farmer public key mismatch")]
    InsuranceFarmerMismatch,
}

#[error_code]
pub enum HarvestError {
    #[msg("Invalid tokenization percentage (must be 1-50)")]
    InvalidTokenizationPercentage,
    #[msg("Invalid offering status for this operation")]
    InvalidOfferingStatus,
    #[msg("Purchase amount does not match token_quantity × token_price")]
    PriceMismatch,
    #[msg("Insufficient deposit amount in escrow")]
    InsufficientDepositAmount,
    #[msg("Farmer public key mismatch")]
    FarmerMismatch,
    #[msg("Cannot close offering with non-zero purchases")]
    NonZeroPurchases,
    #[msg("total_tokens_purchased does not match on-chain vault balance")]
    InvalidTokensPurchased,
    #[msg("Offering has not expired yet")]
    OfferingNotExpired,
    #[msg("Batch distribution exceeds maximum limit")]
    BatchDistributionExceeded,
}

// ─── Events ─────────────────────────────────────────────────────────────────

#[event]
pub struct LoanDisbursed {
    pub farmer: Pubkey,
    pub amount: u64,
    pub tx_signature: String,
}

#[event]
pub struct InsurancePolicyCreated {
    pub farmer: Pubkey,
    pub policy_id: [u8; 16],
    pub payout_amount: u64,
}

#[event]
pub struct PremiumPaid {
    pub farmer: Pubkey,
    pub policy_id: [u8; 16],
    pub premium_amount: u64,
}

#[event]
pub struct PayoutTriggered {
    pub farmer: Pubkey,
    pub policy_id: [u8; 16],
    pub payout_amount: u64,
    pub metric_type: u8,
    pub cumulative_value: u64,
}

// ─── Harvest Events ─────────────────────────────────────────────────────────

#[event]
pub struct OfferingCreated {
    pub farmer: Pubkey,
    pub offering_id: [u8; 16],
    pub total_token_supply: u64,
    pub token_price: u64,
}

#[event]
pub struct TokensPurchased {
    pub offering_id: [u8; 16],
    pub investor: Pubkey,
    pub token_quantity: u64,
    pub total_cost: u64,
}

#[event]
pub struct SettlementDeposited {
    pub offering_id: [u8; 16],
    pub farmer: Pubkey,
    pub deposit_amount: u64,
}

#[event]
pub struct ProfitDistributed {
    pub offering_id: [u8; 16],
    pub batch_index: u32,
    pub total_batches: u32,
    pub batch_total: u64,
}

#[event]
pub struct InvestorsRefunded {
    pub offering_id: [u8; 16],
    pub batch_index: u32,
    pub total_batches: u32,
    pub rejection_mode: bool,
}

#[event]
pub struct OfferingClosed {
    pub offering_id: [u8; 16],
    pub close_type: String,
}
