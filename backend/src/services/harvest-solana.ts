/**
 * Harvest Solana instruction builders — PDA derivation, transaction
 * construction, settlement distribution, and refund submission for the
 * fractional yield tokenization smart contract extension.
 *
 * TODO: Replace the inline instruction discriminators with the generated IDL
 * from `anchor build` output (target/idl/kisanset.json) when the Anchor build
 * pipeline is automated.
 *
 * Requirements: 9.1, 9.2, 9.3, 9.4, 9.4a, 9.5, 9.6, 9.7, 9.8, 9.9, 9.12, 9.13
 */

import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  SYSVAR_RENT_PUBKEY,
} from "@solana/web3.js";
import {
  getAssociatedTokenAddress,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import bs58 from "bs58";

// ─── Commitment Levels ──────────────────────────────────────────────────────

/** Use 'finalized' for settlement/refund transactions to prevent chain fork issues. */
export const SETTLEMENT_COMMITMENT = "finalized" as const;

/** Use 'confirmed' for general (non-critical) operations. */
export const GENERAL_COMMITMENT = "confirmed" as const;

// ─── Instruction Discriminators ─────────────────────────────────────────────
//
// TODO: These are placeholder discriminators. Replace with actual 8-byte
// Anchor discriminators generated from `anchor build` when the harvest
// instructions are compiled. Anchor discriminators are the first 8 bytes of
// SHA256("global:<instruction_name>").
//

/** SHA256("global:initialize_harvest_pool")[0..8] — placeholder */
const INITIALIZE_HARVEST_POOL_DISCRIMINATOR = Buffer.from([
  0x5a, 0x8b, 0x4c, 0x9d, 0x2e, 0x6f, 0x3a, 0xab,
]);

/** SHA256("global:create_harvest_offering")[0..8] — placeholder */
const CREATE_HARVEST_OFFERING_DISCRIMINATOR = Buffer.from([
  0x7c, 0x2d, 0x5e, 0x9f, 0x4a, 0x8b, 0x6c, 0x3d,
]);

/** SHA256("global:purchase_tokens")[0..8] — placeholder */
const PURCHASE_TOKENS_DISCRIMINATOR = Buffer.from([
  0x9e, 0x4f, 0x7a, 0x2b, 0x6c, 0xad, 0x8e, 0x5f,
]);

/** SHA256("global:deposit_settlement_funds")[0..8] — placeholder */
const DEPOSIT_SETTLEMENT_FUNDS_DISCRIMINATOR = Buffer.from([
  0xb0, 0x6b, 0x9c, 0x3d, 0x8e, 0xcf, 0xaa, 0x7b,
]);

/** SHA256("global:settle_offering")[0..8] — placeholder */
const SETTLE_OFFERING_DISCRIMINATOR = Buffer.from([
  0xd2, 0x8d, 0xbe, 0x5f, 0xa0, 0xe1, 0xcc, 0x9d,
]);

/** SHA256("global:refund_investors")[0..8] — placeholder */
const REFUND_INVESTORS_DISCRIMINATOR = Buffer.from([
  0xf4, 0xaf, 0xd0, 0x71, 0xc2, 0x03, 0xee, 0xbf,
]);

/** SHA256("global:close_harvest_offering")[0..8] — placeholder */
const CLOSE_HARVEST_OFFERING_DISCRIMINATOR = Buffer.from([
  0x16, 0xc1, 0xe2, 0x83, 0xe4, 0x25, 0x00, 0xd1,
]);

/** SHA256("global:close_offering_for_purchases")[0..8] — placeholder */
const CLOSE_OFFERING_FOR_PURCHASES_DISCRIMINATOR = Buffer.from([
  0x38, 0xe3, 0x04, 0xa5, 0x06, 0x47, 0x22, 0xf3,
]);

// ─── Connection & Keypair Helpers ───────────────────────────────────────────
// Reuse the same patterns from solana.ts / insurance-solana.ts

/**
 * Get a Solana connection using the configured RPC URL.
 */
function getConnection(
  commitment: "confirmed" | "finalized" = GENERAL_COMMITMENT,
): Connection {
  const rpcUrl = process.env.SOLANA_RPC_URL;
  if (!rpcUrl) {
    throw new Error("SOLANA_RPC_URL environment variable is not set");
  }
  return new Connection(rpcUrl, commitment);
}

/**
 * Get the authority keypair from the SOLANA_AUTHORITY_KEYPAIR env var.
 * The keypair is stored as a base58-encoded secret key.
 */
function getAuthorityKeypair(): Keypair {
  const keypairStr = process.env.SOLANA_AUTHORITY_KEYPAIR;
  if (!keypairStr) {
    throw new Error(
      "SOLANA_AUTHORITY_KEYPAIR environment variable is not set",
    );
  }
  const secretKey = bs58.decode(keypairStr);
  return Keypair.fromSecretKey(secretKey);
}

/**
 * Get the KisanSet program ID from the environment.
 */
function getProgramId(): PublicKey {
  const programIdStr = process.env.KAST_PROGRAM_ID;
  if (!programIdStr) {
    throw new Error("KAST_PROGRAM_ID environment variable is not set");
  }
  return new PublicKey(programIdStr);
}

/**
 * Get the USDC mint address. On devnet, this uses a known USDC devnet mint.
 * In production, this should be the official USDC mint.
 */
function getUsdcMint(): PublicKey {
  const network = process.env.SOLANA_NETWORK || "devnet";
  if (network === "mainnet-beta") {
    return new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  }
  // Devnet USDC (Circle's devnet USDC)
  return new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
}

// ─── UUID Helpers ───────────────────────────────────────────────────────────

/**
 * Converts a UUID string to a 16-byte Buffer.
 * Strips hyphens and parses the resulting 32-character hex string as bytes.
 * Matches the Rust [u8; 16] representation on-chain.
 */
export function uuidToBytes(uuid: string): Buffer {
  const hex = uuid.replace(/-/g, "");
  if (hex.length !== 32) {
    throw new Error(`Invalid UUID hex length: expected 32, got ${hex.length}`);
  }
  return Buffer.from(hex, "hex");
}

// ─── PDA Derivation ─────────────────────────────────────────────────────────

/**
 * Derives the HarvestEscrowPool PDA.
 * Seeds: [b"harvest_escrow_pool"]
 */
export function getHarvestEscrowPoolPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("harvest_escrow_pool")],
    getProgramId(),
  );
}

/**
 * Derives the HarvestOfferingAccount PDA for a specific offering.
 * Seeds: [b"harvest_offering", offering_id_bytes]
 */
export function getHarvestOfferingPDA(
  offeringId: string,
): [PublicKey, number] {
  const idBytes = uuidToBytes(offeringId);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("harvest_offering"), idBytes],
    getProgramId(),
  );
}

/**
 * Derives the Harvest_Escrow_PDA for a specific offering.
 * Seeds: [b"harvest_escrow", offering_id_bytes]
 */
export function getHarvestEscrowPDA(
  offeringId: string,
): [PublicKey, number] {
  const idBytes = uuidToBytes(offeringId);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("harvest_escrow"), idBytes],
    getProgramId(),
  );
}

/**
 * Derives the Treasury PDA (reused from solana.ts pattern).
 * Seeds: [b"treasury"]
 */
function getTreasuryPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("treasury")],
    getProgramId(),
  );
}


// ─── Instruction Data Serialization ─────────────────────────────────────────
//
// Manual serialization matching Anchor's Borsh layout.
// TODO: Replace with generated IDL-based serialization when Anchor build
// pipeline is automated.
//

/**
 * Serializes CreateHarvestOffering instruction data.
 *
 * Layout (after 8-byte discriminator):
 *   offering_id:              [u8; 16]
 *   total_token_supply:       u64 (LE)
 *   token_price:              u64 (LE)
 *   tokenization_percentage:  u16 (LE)
 *   expected_harvest_date:    i64 (LE)
 */
function serializeCreateOfferingData(
  offeringId: string,
  totalTokenSupply: number,
  tokenPriceBaseUnits: number,
  tokenizationPercentage: number,
  expectedHarvestDate: number,
): Buffer {
  const idBytes = uuidToBytes(offeringId);

  // 8 (discriminator) + 16 (uuid) + 8 (supply) + 8 (price) + 2 (pct) + 8 (date) = 50
  const data = Buffer.alloc(50);
  let offset = 0;

  CREATE_HARVEST_OFFERING_DISCRIMINATOR.copy(data, offset);
  offset += 8;

  idBytes.copy(data, offset);
  offset += 16;

  data.writeBigUInt64LE(BigInt(totalTokenSupply), offset);
  offset += 8;

  data.writeBigUInt64LE(BigInt(tokenPriceBaseUnits), offset);
  offset += 8;

  data.writeUInt16LE(tokenizationPercentage, offset);
  offset += 2;

  data.writeBigInt64LE(BigInt(expectedHarvestDate), offset);

  return data;
}

/**
 * Serializes PurchaseTokens instruction data.
 *
 * Layout (after 8-byte discriminator):
 *   token_quantity:      u64 (LE)
 *   total_cost:          u64 (LE)
 */
function serializePurchaseTokensData(
  tokenQuantity: number,
  totalCostBaseUnits: number,
): Buffer {
  // 8 (discriminator) + 8 (quantity) + 8 (cost) = 24
  const data = Buffer.alloc(24);
  let offset = 0;

  PURCHASE_TOKENS_DISCRIMINATOR.copy(data, offset);
  offset += 8;

  data.writeBigUInt64LE(BigInt(tokenQuantity), offset);
  offset += 8;

  data.writeBigUInt64LE(BigInt(totalCostBaseUnits), offset);

  return data;
}

/**
 * Serializes DepositSettlementFunds instruction data.
 *
 * Layout (after 8-byte discriminator):
 *   deposit_amount: u64 (LE)
 */
function serializeDepositData(depositAmountBaseUnits: number): Buffer {
  // 8 (discriminator) + 8 (amount) = 16
  const data = Buffer.alloc(16);
  DEPOSIT_SETTLEMENT_FUNDS_DISCRIMINATOR.copy(data, 0);
  data.writeBigUInt64LE(BigInt(depositAmountBaseUnits), 8);
  return data;
}

/**
 * Serializes SettleOffering instruction data.
 *
 * Layout (after 8-byte discriminator):
 *   batch_index:             u32 (LE)
 *   total_batches:           u32 (LE)
 *   num_investors:           u32 (LE)
 *   investor_shares:         [u64; num_investors] (LE each)
 *   platform_fee:            u64 (LE)
 *   total_tokens_purchased:  u64 (LE)
 */
function serializeSettleBatchData(
  batchIndex: number,
  totalBatches: number,
  investorShares: number[],
  platformFeeBaseUnits: number,
  totalTokensPurchased: number,
): Buffer {
  const numInvestors = investorShares.length;
  // 8 (disc) + 4 (batch_idx) + 4 (total_batches) + 4 (num_investors) + 8*N (shares) + 8 (fee) + 8 (total_tokens) = 36 + 8*N
  const size = 36 + 8 * numInvestors;
  const data = Buffer.alloc(size);
  let offset = 0;

  SETTLE_OFFERING_DISCRIMINATOR.copy(data, offset);
  offset += 8;

  data.writeUInt32LE(batchIndex, offset);
  offset += 4;

  data.writeUInt32LE(totalBatches, offset);
  offset += 4;

  data.writeUInt32LE(numInvestors, offset);
  offset += 4;

  for (const share of investorShares) {
    data.writeBigUInt64LE(BigInt(share), offset);
    offset += 8;
  }

  data.writeBigUInt64LE(BigInt(platformFeeBaseUnits), offset);
  offset += 8;

  data.writeBigUInt64LE(BigInt(totalTokensPurchased), offset);

  return data;
}

/**
 * Serializes RefundInvestors instruction data.
 *
 * Layout (after 8-byte discriminator):
 *   batch_index:     u32 (LE)
 *   total_batches:   u32 (LE)
 *   num_investors:   u32 (LE)
 *   refund_amounts:  [u64; num_investors] (LE each)
 *   rejection_mode:  u8 (0 = false, 1 = true)
 */
function serializeRefundBatchData(
  batchIndex: number,
  totalBatches: number,
  refundAmounts: number[],
  rejectionMode: boolean,
): Buffer {
  const numInvestors = refundAmounts.length;
  // 8 (disc) + 4 (batch_idx) + 4 (total_batches) + 4 (num_investors) + 8*N (amounts) + 1 (rejection_mode) = 21 + 8*N
  const size = 21 + 8 * numInvestors;
  const data = Buffer.alloc(size);
  let offset = 0;

  REFUND_INVESTORS_DISCRIMINATOR.copy(data, offset);
  offset += 8;

  data.writeUInt32LE(batchIndex, offset);
  offset += 4;

  data.writeUInt32LE(totalBatches, offset);
  offset += 4;

  data.writeUInt32LE(numInvestors, offset);
  offset += 4;

  for (const amount of refundAmounts) {
    data.writeBigUInt64LE(BigInt(amount), offset);
    offset += 8;
  }

  data.writeUInt8(rejectionMode ? 1 : 0, offset);

  return data;
}

/**
 * Serializes CloseHarvestOffering instruction data.
 * Only the discriminator — no additional args.
 */
function serializeCloseOfferingData(): Buffer {
  const data = Buffer.alloc(8);
  CLOSE_HARVEST_OFFERING_DISCRIMINATOR.copy(data, 0);
  return data;
}

/**
 * Serializes CloseOfferingForPurchases instruction data.
 * Only the discriminator — no additional args.
 */
function serializeCloseForPurchasesData(): Buffer {
  const data = Buffer.alloc(8);
  CLOSE_OFFERING_FOR_PURCHASES_DISCRIMINATOR.copy(data, 0);
  return data;
}


// ─── Instruction Builders ───────────────────────────────────────────────────

/**
 * Builds a CreateHarvestOffering TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. harvest_escrow_pool       (writable, PDA)
 *   1. harvest_offering_account  (writable, PDA — init)
 *   2. token_mint                (writable — init)
 *   3. vault_ata                 (writable — init)
 *   4. harvest_escrow            (writable, PDA — init)
 *   5. escrow_usdc_ata           (writable — init)
 *   6. farmer                    (read-only)
 *   7. usdc_mint                 (read-only)
 *   8. authority                 (writable, signer)
 *   9. system_program            (read-only)
 *  10. token_program             (read-only)
 *  11. associated_token_program  (read-only)
 *  12. rent                      (read-only)
 */
async function buildCreateOfferingInstruction(
  farmerPubkey: PublicKey,
  offeringId: string,
  totalTokenSupply: number,
  tokenPriceBaseUnits: number,
  tokenizationPercentage: number,
  expectedHarvestDate: number,
  authority: PublicKey,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const usdcMint = getUsdcMint();
  const [escrowPoolPDA] = getHarvestEscrowPoolPDA();
  const [offeringPDA] = getHarvestOfferingPDA(offeringId);
  const [escrowPDA] = getHarvestEscrowPDA(offeringId);

  // Token mint is a PDA derived from the offering — the program creates it
  // For instruction building, we derive a deterministic mint address
  const [tokenMintPDA] = PublicKey.findProgramAddressSync(
    [Buffer.from("harvest_mint"), uuidToBytes(offeringId)],
    programId,
  );

  // Vault ATA: token account owned by the offering PDA
  const vaultAta = await getAssociatedTokenAddress(
    tokenMintPDA,
    offeringPDA,
    true, // allowOwnerOffCurve for PDA
  );

  // Escrow USDC ATA: USDC account owned by the escrow PDA
  const escrowUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    escrowPDA,
    true,
  );

  const data = serializeCreateOfferingData(
    offeringId,
    totalTokenSupply,
    tokenPriceBaseUnits,
    tokenizationPercentage,
    expectedHarvestDate,
  );

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: escrowPoolPDA, isSigner: false, isWritable: true },
      { pubkey: offeringPDA, isSigner: false, isWritable: true },
      { pubkey: tokenMintPDA, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: true },
      { pubkey: escrowPDA, isSigner: false, isWritable: true },
      { pubkey: escrowUsdcAta, isSigner: false, isWritable: true },
      { pubkey: farmerPubkey, isSigner: false, isWritable: false },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      {
        pubkey: ASSOCIATED_TOKEN_PROGRAM_ID,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

/**
 * Builds a PurchaseTokens TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. harvest_offering_account  (writable, PDA)
 *   1. vault_ata                 (writable — token source)
 *   2. escrow_usdc_ata           (writable — USDC destination)
 *   3. investor                  (signer)
 *   4. investor_usdc_ata         (writable — USDC source)
 *   5. investor_token_ata        (writable — token destination, init_if_needed)
 *   6. token_mint                (read-only)
 *   7. usdc_mint                 (read-only)
 *   8. token_program             (read-only)
 *   9. associated_token_program  (read-only)
 *  10. system_program            (read-only)
 */
async function buildPurchaseInstruction(
  investorPubkey: PublicKey,
  offeringId: string,
  tokenQuantity: number,
  totalCostBaseUnits: number,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const usdcMint = getUsdcMint();
  const [offeringPDA] = getHarvestOfferingPDA(offeringId);
  const [escrowPDA] = getHarvestEscrowPDA(offeringId);

  const [tokenMintPDA] = PublicKey.findProgramAddressSync(
    [Buffer.from("harvest_mint"), uuidToBytes(offeringId)],
    programId,
  );

  const vaultAta = await getAssociatedTokenAddress(
    tokenMintPDA,
    offeringPDA,
    true,
  );

  const escrowUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    escrowPDA,
    true,
  );

  const investorUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    investorPubkey,
  );

  const investorTokenAta = await getAssociatedTokenAddress(
    tokenMintPDA,
    investorPubkey,
  );

  const data = serializePurchaseTokensData(tokenQuantity, totalCostBaseUnits);

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: offeringPDA, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: true },
      { pubkey: escrowUsdcAta, isSigner: false, isWritable: true },
      { pubkey: investorPubkey, isSigner: true, isWritable: false },
      { pubkey: investorUsdcAta, isSigner: false, isWritable: true },
      { pubkey: investorTokenAta, isSigner: false, isWritable: true },
      { pubkey: tokenMintPDA, isSigner: false, isWritable: false },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      {
        pubkey: ASSOCIATED_TOKEN_PROGRAM_ID,
        isSigner: false,
        isWritable: false,
      },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

/**
 * Builds a DepositSettlementFunds TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. harvest_offering_account  (writable, PDA)
 *   1. harvest_escrow            (writable, PDA)
 *   2. escrow_usdc_ata           (writable — USDC destination)
 *   3. farmer                    (signer)
 *   4. farmer_usdc_ata           (writable — USDC source)
 *   5. usdc_mint                 (read-only)
 *   6. token_program             (read-only)
 */
async function buildDepositInstruction(
  farmerPubkey: PublicKey,
  offeringId: string,
  depositAmountBaseUnits: number,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const usdcMint = getUsdcMint();
  const [offeringPDA] = getHarvestOfferingPDA(offeringId);
  const [escrowPDA] = getHarvestEscrowPDA(offeringId);

  const escrowUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    escrowPDA,
    true,
  );

  const farmerUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    farmerPubkey,
  );

  const data = serializeDepositData(depositAmountBaseUnits);

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: offeringPDA, isSigner: false, isWritable: true },
      { pubkey: escrowPDA, isSigner: false, isWritable: true },
      { pubkey: escrowUsdcAta, isSigner: false, isWritable: true },
      { pubkey: farmerPubkey, isSigner: true, isWritable: false },
      { pubkey: farmerUsdcAta, isSigner: false, isWritable: true },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

/**
 * Builds a SettleOffering TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. harvest_offering_account  (writable, PDA)
 *   1. harvest_escrow            (writable, PDA)
 *   2. escrow_usdc_ata           (writable — USDC source)
 *   3. vault_ata                 (read-only — for cross-validation on batch 0)
 *   4. treasury                  (writable, PDA — platform fee destination)
 *   5. treasury_usdc_ata         (writable — platform fee USDC destination)
 *   6. farmer                    (read-only)
 *   7. farmer_usdc_ata           (writable — farmer remainder destination)
 *   8. authority                 (signer)
 *   9. usdc_mint                 (read-only)
 *  10. token_program             (read-only)
 *  11..N. investor_usdc_atas     (writable — one per investor in batch)
 */
async function buildSettleBatchInstruction(
  offeringId: string,
  batchIndex: number,
  totalBatches: number,
  investorAddresses: PublicKey[],
  investorShares: number[],
  platformFeeBaseUnits: number,
  farmerPubkey: PublicKey,
  totalTokensPurchased: number,
  authority: PublicKey,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const usdcMint = getUsdcMint();
  const [offeringPDA] = getHarvestOfferingPDA(offeringId);
  const [escrowPDA] = getHarvestEscrowPDA(offeringId);
  const [treasuryPDA] = getTreasuryPDA();

  const [tokenMintPDA] = PublicKey.findProgramAddressSync(
    [Buffer.from("harvest_mint"), uuidToBytes(offeringId)],
    programId,
  );

  const escrowUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    escrowPDA,
    true,
  );

  const vaultAta = await getAssociatedTokenAddress(
    tokenMintPDA,
    offeringPDA,
    true,
  );

  const treasuryUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    treasuryPDA,
    true,
  );

  const farmerUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    farmerPubkey,
  );

  // Resolve investor USDC ATAs
  const investorAtaKeys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] = [];
  for (const investorAddr of investorAddresses) {
    const investorAta = await getAssociatedTokenAddress(usdcMint, investorAddr);
    investorAtaKeys.push({
      pubkey: investorAta,
      isSigner: false,
      isWritable: true,
    });
  }

  const data = serializeSettleBatchData(
    batchIndex,
    totalBatches,
    investorShares,
    platformFeeBaseUnits,
    totalTokensPurchased,
  );

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: offeringPDA, isSigner: false, isWritable: true },
      { pubkey: escrowPDA, isSigner: false, isWritable: true },
      { pubkey: escrowUsdcAta, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: false },
      { pubkey: treasuryPDA, isSigner: false, isWritable: true },
      { pubkey: treasuryUsdcAta, isSigner: false, isWritable: true },
      { pubkey: farmerPubkey, isSigner: false, isWritable: false },
      { pubkey: farmerUsdcAta, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ...investorAtaKeys,
    ],
    data,
  });
}

/**
 * Builds a RefundInvestors TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. harvest_offering_account  (writable, PDA)
 *   1. harvest_escrow            (writable, PDA)
 *   2. escrow_usdc_ata           (writable — USDC source)
 *   3. authority                 (signer)
 *   4. usdc_mint                 (read-only)
 *   5. token_program             (read-only)
 *   6..N. investor_usdc_atas     (writable — one per investor in batch)
 */
async function buildRefundBatchInstruction(
  offeringId: string,
  batchIndex: number,
  totalBatches: number,
  investorAddresses: PublicKey[],
  refundAmounts: number[],
  rejectionMode: boolean,
  authority: PublicKey,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const usdcMint = getUsdcMint();
  const [offeringPDA] = getHarvestOfferingPDA(offeringId);
  const [escrowPDA] = getHarvestEscrowPDA(offeringId);

  const escrowUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    escrowPDA,
    true,
  );

  // Resolve investor USDC ATAs
  const investorAtaKeys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] = [];
  for (const investorAddr of investorAddresses) {
    const investorAta = await getAssociatedTokenAddress(usdcMint, investorAddr);
    investorAtaKeys.push({
      pubkey: investorAta,
      isSigner: false,
      isWritable: true,
    });
  }

  const data = serializeRefundBatchData(
    batchIndex,
    totalBatches,
    refundAmounts,
    rejectionMode,
  );

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: offeringPDA, isSigner: false, isWritable: true },
      { pubkey: escrowPDA, isSigner: false, isWritable: true },
      { pubkey: escrowUsdcAta, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ...investorAtaKeys,
    ],
    data,
  });
}

/**
 * Builds a CloseHarvestOffering TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. harvest_offering_account  (writable, PDA — close)
 *   1. vault_ata                 (writable — burn tokens + close)
 *   2. token_mint                (writable — burn authority)
 *   3. harvest_escrow            (writable, PDA — close)
 *   4. escrow_usdc_ata           (writable — close)
 *   5. authority                 (writable, signer — receives rent)
 *   6. token_program             (read-only)
 *   7. system_program            (read-only)
 */
async function buildCloseOfferingInstruction(
  offeringId: string,
  authority: PublicKey,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const [offeringPDA] = getHarvestOfferingPDA(offeringId);
  const [escrowPDA] = getHarvestEscrowPDA(offeringId);
  const usdcMint = getUsdcMint();

  const [tokenMintPDA] = PublicKey.findProgramAddressSync(
    [Buffer.from("harvest_mint"), uuidToBytes(offeringId)],
    programId,
  );

  const vaultAta = await getAssociatedTokenAddress(
    tokenMintPDA,
    offeringPDA,
    true,
  );

  const escrowUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    escrowPDA,
    true,
  );

  const data = serializeCloseOfferingData();

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: offeringPDA, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: true },
      { pubkey: tokenMintPDA, isSigner: false, isWritable: true },
      { pubkey: escrowPDA, isSigner: false, isWritable: true },
      { pubkey: escrowUsdcAta, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

/**
 * Builds a CloseOfferingForPurchases TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. harvest_offering_account  (writable, PDA)
 *   1. authority                 (signer)
 */
async function buildCloseForPurchasesInstruction(
  offeringId: string,
  authority: PublicKey,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const [offeringPDA] = getHarvestOfferingPDA(offeringId);

  const data = serializeCloseForPurchasesData();

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: offeringPDA, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: false },
    ],
    data,
  });
}


// ─── Public Transaction Builders ────────────────────────────────────────────

/**
 * Builds and submits a CreateHarvestOffering transaction.
 * Signed by SOLANA_AUTHORITY_KEYPAIR.
 * Creates: HarvestOfferingAccount PDA, SPL token mint, vault ATA,
 * escrow PDA + USDC ATA.
 *
 * @param farmerPubkey - The farmer's Solana public key
 * @param offeringId - UUID of the offering
 * @param totalTokenSupply - Total tokens to mint
 * @param tokenPriceBaseUnits - Token price in USDC base units (1 USDC = 1_000_000)
 * @param tokenizationPercentage - Percentage of yield tokenized (1–50)
 * @param expectedHarvestDate - Unix timestamp of expected harvest date
 * @returns Transaction signature
 */
export async function submitCreateOffering(
  farmerPubkey: PublicKey,
  offeringId: string,
  totalTokenSupply: number,
  tokenPriceBaseUnits: number,
  tokenizationPercentage: number,
  expectedHarvestDate: number,
): Promise<string> {
  const authority = getAuthorityKeypair();
  const connection = getConnection(GENERAL_COMMITMENT);

  const createOfferingIx = await buildCreateOfferingInstruction(
    farmerPubkey,
    offeringId,
    totalTokenSupply,
    tokenPriceBaseUnits,
    tokenizationPercentage,
    expectedHarvestDate,
    authority.publicKey,
  );

  const transaction = new Transaction();
  transaction.add(createOfferingIx);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(GENERAL_COMMITMENT);
  transaction.recentBlockhash = blockhash;
  transaction.lastValidBlockHeight = lastValidBlockHeight;
  transaction.feePayer = authority.publicKey;
  transaction.sign(authority);

  const txSignature = await connection.sendRawTransaction(
    transaction.serialize(),
    { skipPreflight: false },
  );

  await connection.confirmTransaction(
    { signature: txSignature, blockhash, lastValidBlockHeight },
    GENERAL_COMMITMENT,
  );

  return txSignature;
}

/**
 * Builds an unsigned PurchaseTokens transaction.
 * Transfers USDC from investor ATA to escrow, tokens from vault to investor ATA.
 * The investor must sign this transaction via wallet adapter.
 *
 * @param investorPubkey - The investor's Solana public key
 * @param offeringId - UUID of the offering
 * @param tokenQuantity - Number of tokens to purchase
 * @param totalCostBaseUnits - Total cost in USDC base units
 * @returns Unsigned Transaction for client-side signing
 */
export async function buildPurchaseTransaction(
  investorPubkey: PublicKey,
  offeringId: string,
  tokenQuantity: number,
  totalCostBaseUnits: number,
): Promise<Transaction> {
  const connection = getConnection(GENERAL_COMMITMENT);

  const purchaseIx = await buildPurchaseInstruction(
    investorPubkey,
    offeringId,
    tokenQuantity,
    totalCostBaseUnits,
  );

  const transaction = new Transaction();
  transaction.add(purchaseIx);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(GENERAL_COMMITMENT);
  transaction.recentBlockhash = blockhash;
  transaction.lastValidBlockHeight = lastValidBlockHeight;
  transaction.feePayer = investorPubkey;

  return transaction;
}

/**
 * Builds an unsigned DepositSettlementFunds transaction.
 * Transfers farmer_deposit_usdc from farmer ATA to escrow.
 * The farmer must sign this transaction via wallet adapter.
 *
 * @param farmerPubkey - The farmer's Solana public key
 * @param offeringId - UUID of the offering
 * @param depositAmountBaseUnits - Deposit amount in USDC base units
 * @returns Unsigned Transaction for client-side signing
 */
export async function buildDepositTransaction(
  farmerPubkey: PublicKey,
  offeringId: string,
  depositAmountBaseUnits: number,
): Promise<Transaction> {
  const connection = getConnection(GENERAL_COMMITMENT);

  const depositIx = await buildDepositInstruction(
    farmerPubkey,
    offeringId,
    depositAmountBaseUnits,
  );

  const transaction = new Transaction();
  transaction.add(depositIx);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(GENERAL_COMMITMENT);
  transaction.recentBlockhash = blockhash;
  transaction.lastValidBlockHeight = lastValidBlockHeight;
  transaction.feePayer = farmerPubkey;

  return transaction;
}

/**
 * Builds and submits a SettleOffering batch transaction.
 * Signed by SOLANA_AUTHORITY_KEYPAIR.
 * Distributes investor shares; final batch includes platform fee + farmer remainder.
 *
 * Batch 0: validates escrow balance + vault cross-check.
 * Final batch (batchIndex === totalBatches - 1): platform fee to Treasury + remaining to farmer.
 *
 * @param offeringId - UUID of the offering
 * @param batchIndex - Current batch index (0-based)
 * @param totalBatches - Total number of batches
 * @param investorAddresses - Investor public keys in this batch
 * @param investorShares - USDC share amounts (base units) for each investor
 * @param platformFeeBaseUnits - Platform fee in USDC base units (applied on final batch)
 * @param farmerPubkey - The farmer's Solana public key
 * @param totalTokensPurchased - Total tokens purchased across all investors
 * @returns Transaction signature
 */
export async function submitSettleBatch(
  offeringId: string,
  batchIndex: number,
  totalBatches: number,
  investorAddresses: PublicKey[],
  investorShares: number[],
  platformFeeBaseUnits: number,
  farmerPubkey: PublicKey,
  totalTokensPurchased: number,
): Promise<string> {
  const authority = getAuthorityKeypair();
  const connection = getConnection(SETTLEMENT_COMMITMENT);

  const settleIx = await buildSettleBatchInstruction(
    offeringId,
    batchIndex,
    totalBatches,
    investorAddresses,
    investorShares,
    platformFeeBaseUnits,
    farmerPubkey,
    totalTokensPurchased,
    authority.publicKey,
  );

  const transaction = new Transaction();
  transaction.add(settleIx);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(SETTLEMENT_COMMITMENT);
  transaction.recentBlockhash = blockhash;
  transaction.lastValidBlockHeight = lastValidBlockHeight;
  transaction.feePayer = authority.publicKey;
  transaction.sign(authority);

  const txSignature = await connection.sendRawTransaction(
    transaction.serialize(),
    { skipPreflight: false },
  );

  await connection.confirmTransaction(
    { signature: txSignature, blockhash, lastValidBlockHeight },
    SETTLEMENT_COMMITMENT,
  );

  return txSignature;
}

/**
 * Builds and submits a RefundInvestors batch transaction.
 * Signed by SOLANA_AUTHORITY_KEYPAIR.
 * rejectionMode: true skips expiry validation, checks Settling/DepositConfirmed status.
 * rejectionMode: false validates expected_harvest_date + 30 days < clock.
 *
 * @param offeringId - UUID of the offering
 * @param batchIndex - Current batch index (0-based)
 * @param totalBatches - Total number of batches
 * @param investorAddresses - Investor public keys in this batch
 * @param refundAmounts - Refund amounts (base units) for each investor
 * @param rejectionMode - If true, skips expiry check (for operator rejection)
 * @returns Transaction signature
 */
export async function submitRefundBatch(
  offeringId: string,
  batchIndex: number,
  totalBatches: number,
  investorAddresses: PublicKey[],
  refundAmounts: number[],
  rejectionMode: boolean,
): Promise<string> {
  const authority = getAuthorityKeypair();
  const connection = getConnection(SETTLEMENT_COMMITMENT);

  const refundIx = await buildRefundBatchInstruction(
    offeringId,
    batchIndex,
    totalBatches,
    investorAddresses,
    refundAmounts,
    rejectionMode,
    authority.publicKey,
  );

  const transaction = new Transaction();
  transaction.add(refundIx);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(SETTLEMENT_COMMITMENT);
  transaction.recentBlockhash = blockhash;
  transaction.lastValidBlockHeight = lastValidBlockHeight;
  transaction.feePayer = authority.publicKey;
  transaction.sign(authority);

  const txSignature = await connection.sendRawTransaction(
    transaction.serialize(),
    { skipPreflight: false },
  );

  await connection.confirmTransaction(
    { signature: txSignature, blockhash, lastValidBlockHeight },
    SETTLEMENT_COMMITMENT,
  );

  return txSignature;
}

/**
 * Builds and submits a CloseHarvestOffering transaction.
 * Burns tokens, closes PDA accounts, returns rent. For zero-purchase cancellation.
 * Signed by SOLANA_AUTHORITY_KEYPAIR.
 *
 * @param offeringId - UUID of the offering to close
 * @returns Transaction signature
 */
export async function submitCloseOffering(
  offeringId: string,
): Promise<string> {
  const authority = getAuthorityKeypair();
  const connection = getConnection(GENERAL_COMMITMENT);

  const closeIx = await buildCloseOfferingInstruction(
    offeringId,
    authority.publicKey,
  );

  const transaction = new Transaction();
  transaction.add(closeIx);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(GENERAL_COMMITMENT);
  transaction.recentBlockhash = blockhash;
  transaction.lastValidBlockHeight = lastValidBlockHeight;
  transaction.feePayer = authority.publicKey;
  transaction.sign(authority);

  const txSignature = await connection.sendRawTransaction(
    transaction.serialize(),
    { skipPreflight: false },
  );

  await connection.confirmTransaction(
    { signature: txSignature, blockhash, lastValidBlockHeight },
    GENERAL_COMMITMENT,
  );

  return txSignature;
}

/**
 * Builds and submits a CloseOfferingForPurchases transaction.
 * Updates on-chain status to Closed. Does not close accounts.
 * Signed by SOLANA_AUTHORITY_KEYPAIR.
 *
 * @param offeringId - UUID of the offering to close for purchases
 * @returns Transaction signature
 */
export async function submitCloseForPurchases(
  offeringId: string,
): Promise<string> {
  const authority = getAuthorityKeypair();
  const connection = getConnection(GENERAL_COMMITMENT);

  const closeIx = await buildCloseForPurchasesInstruction(
    offeringId,
    authority.publicKey,
  );

  const transaction = new Transaction();
  transaction.add(closeIx);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(GENERAL_COMMITMENT);
  transaction.recentBlockhash = blockhash;
  transaction.lastValidBlockHeight = lastValidBlockHeight;
  transaction.feePayer = authority.publicKey;
  transaction.sign(authority);

  const txSignature = await connection.sendRawTransaction(
    transaction.serialize(),
    { skipPreflight: false },
  );

  await connection.confirmTransaction(
    { signature: txSignature, blockhash, lastValidBlockHeight },
    GENERAL_COMMITMENT,
  );

  return txSignature;
}

// ─── Balance Readers ────────────────────────────────────────────────────────

/**
 * Reads the on-chain USDC balance of a Harvest_Escrow_PDA.
 * Returns the balance in USDC base units (1 USDC = 1_000_000).
 *
 * @param offeringId - UUID of the offering
 * @returns USDC balance in base units, or 0 if the account doesn't exist
 */
export async function getEscrowBalance(offeringId: string): Promise<number> {
  const connection = getConnection(GENERAL_COMMITMENT);
  const usdcMint = getUsdcMint();
  const [escrowPDA] = getHarvestEscrowPDA(offeringId);

  const escrowUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    escrowPDA,
    true,
  );

  try {
    const accountInfo = await connection.getTokenAccountBalance(escrowUsdcAta);
    return Number(accountInfo.value.amount);
  } catch {
    // Account may not exist yet (e.g., offering not yet created on-chain)
    return 0;
  }
}

/**
 * Reads the on-chain token vault ATA balance for an offering.
 * Returns the number of Harvest Tokens remaining in the vault.
 *
 * @param offeringId - UUID of the offering
 * @returns Token count in the vault, or 0 if the account doesn't exist
 */
export async function getVaultBalance(offeringId: string): Promise<number> {
  const connection = getConnection(GENERAL_COMMITMENT);
  const programId = getProgramId();
  const [offeringPDA] = getHarvestOfferingPDA(offeringId);

  const [tokenMintPDA] = PublicKey.findProgramAddressSync(
    [Buffer.from("harvest_mint"), uuidToBytes(offeringId)],
    programId,
  );

  const vaultAta = await getAssociatedTokenAddress(
    tokenMintPDA,
    offeringPDA,
    true,
  );

  try {
    const accountInfo = await connection.getTokenAccountBalance(vaultAta);
    return Number(accountInfo.value.amount);
  } catch {
    // Account may not exist yet
    return 0;
  }
}