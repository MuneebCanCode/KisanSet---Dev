/**
 * Insurance Solana instruction builders — PDA derivation, transaction
 * construction, and payout submission for the parametric weather insurance
 * smart contract extension.
 *
 * TODO: Replace the inline IDL with the generated IDL JSON from `anchor build`
 * output (target/idl/kisanset.json) when the Anchor build pipeline is automated.
 *
 * Requirements: 6.1, 6.2, 6.5, 6.7, 9.1, 9.2, 9.3, 9.3a, 9.3b, 9.4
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
import { PAYOUT_RETRY_CONFIG } from "@kisanset/shared/constants.js";

// ─── Commitment Levels ──────────────────────────────────────────────────────

/** Use 'finalized' for payout transactions to prevent chain fork issues. */
export const PAYOUT_COMMITMENT = "finalized" as const;

/** Use 'confirmed' for general (non-critical) operations. */
export const GENERAL_COMMITMENT = "confirmed" as const;

// ─── Solana Transaction Size Limit ──────────────────────────────────────────

const SOLANA_TX_SIZE_LIMIT = 1232;

// ─── Instruction Discriminators ─────────────────────────────────────────────
//
// TODO: These are placeholder discriminators. Replace with actual 8-byte
// Anchor discriminators generated from `anchor build` when the insurance
// instructions are compiled. Anchor discriminators are the first 8 bytes of
// SHA256("global:<instruction_name>").
//

/** SHA256("global:initialize_insurance_pool")[0..8] — placeholder */
const INITIALIZE_INSURANCE_POOL_DISCRIMINATOR = Buffer.from([
  0x4a, 0x7b, 0x3c, 0x8d, 0x1e, 0x5f, 0x2a, 0x9b,
]);

/** SHA256("global:create_policy")[0..8] — placeholder */
const CREATE_POLICY_DISCRIMINATOR = Buffer.from([
  0x6c, 0x1d, 0x4e, 0x8f, 0x3a, 0x7b, 0x5c, 0x2d,
]);

/** SHA256("global:pay_premium")[0..8] — placeholder */
const PAY_PREMIUM_DISCRIMINATOR = Buffer.from([
  0x8e, 0x3f, 0x6a, 0x1b, 0x5c, 0x9d, 0x7e, 0x4f,
]);

/** SHA256("global:trigger_payout")[0..8] — placeholder */
const TRIGGER_PAYOUT_DISCRIMINATOR = Buffer.from([
  0xa0, 0x5b, 0x8c, 0x2d, 0x7e, 0xbf, 0x9a, 0x6b,
]);

// ─── Connection & Keypair Helpers ───────────────────────────────────────────
// Reuse the same patterns from solana.ts

/**
 * Get a Solana connection using the configured RPC URL.
 */
function getConnection(commitment: "confirmed" | "finalized" = GENERAL_COMMITMENT): Connection {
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
    throw new Error("SOLANA_AUTHORITY_KEYPAIR environment variable is not set");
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


// ─── PDA Derivation ─────────────────────────────────────────────────────────

/**
 * Derives the Insurance Pool PDA.
 * Seeds: [b"insurance_pool"]
 */
export function getInsurancePoolPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("insurance_pool")],
    getProgramId(),
  );
}

/**
 * Derives the InsurancePolicyAccount PDA for a specific farmer and policy UUID.
 * Seeds: [b"insurance_policy", farmer_pubkey, uuid_bytes_16]
 *
 * The UUID is converted from its string representation (with or without hyphens)
 * to a 16-byte Buffer by stripping hyphens and parsing the 32-char hex string.
 * This matches the Rust [u8; 16] representation on-chain.
 */
export function getInsurancePolicyPDA(
  farmer: PublicKey,
  policyUuid: string,
): [PublicKey, number] {
  const uuidBytes = uuidToBytes(policyUuid);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("insurance_policy"), farmer.toBuffer(), uuidBytes],
    getProgramId(),
  );
}

/**
 * Converts a UUID string to a 16-byte Buffer.
 * Strips hyphens and parses the resulting 32-character hex string as bytes.
 */
export function uuidToBytes(uuid: string): Buffer {
  const hex = uuid.replace(/-/g, "");
  if (hex.length !== 32) {
    throw new Error(`Invalid UUID hex length: expected 32, got ${hex.length}`);
  }
  return Buffer.from(hex, "hex");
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
 * Serializes CreatePolicy instruction data.
 *
 * Layout (after 8-byte discriminator):
 *   policy_id:        [u8; 16]
 *   payout_amount:    u64 (LE)
 *   coverage_type:    u8 (0=Drought, 1=Flood, 2=Both)
 *   drought_threshold: u64 (LE)
 *   flood_threshold:  u64 (LE)
 *   coverage_days:    u32 (LE)
 */
function serializeCreatePolicyData(
  policyUuid: string,
  payoutBaseUnits: number,
  coverageType: number,
  droughtThreshold: number,
  floodThreshold: number,
  coverageDays: number,
): Buffer {
  const uuidBytes = uuidToBytes(policyUuid);

  // 8 (discriminator) + 16 (uuid) + 8 (payout) + 1 (coverage_type) + 8 (drought) + 8 (flood) + 4 (days) = 53
  const data = Buffer.alloc(53);
  let offset = 0;

  CREATE_POLICY_DISCRIMINATOR.copy(data, offset);
  offset += 8;

  uuidBytes.copy(data, offset);
  offset += 16;

  data.writeBigUInt64LE(BigInt(payoutBaseUnits), offset);
  offset += 8;

  data.writeUInt8(coverageType, offset);
  offset += 1;

  data.writeBigUInt64LE(BigInt(droughtThreshold), offset);
  offset += 8;

  data.writeBigUInt64LE(BigInt(floodThreshold), offset);
  offset += 8;

  data.writeUInt32LE(coverageDays, offset);

  return data;
}

/**
 * Serializes PayPremium instruction data.
 *
 * Layout (after 8-byte discriminator):
 *   premium_amount: u64 (LE)
 */
function serializePayPremiumData(premiumBaseUnits: number): Buffer {
  // 8 (discriminator) + 8 (premium) = 16
  const data = Buffer.alloc(16);
  PAY_PREMIUM_DISCRIMINATOR.copy(data, 0);
  data.writeBigUInt64LE(BigInt(premiumBaseUnits), 8);
  return data;
}

/**
 * Serializes TriggerPayout instruction data.
 *
 * Layout (after 8-byte discriminator):
 *   metric_type:             u8
 *   cumulative_value:        u64 (LE)
 *   observation_window_hours: u32 (LE)
 *   observation_timestamp:   i64 (LE)
 */
function serializeTriggerPayoutData(
  metricType: number,
  cumulativeValue: number,
  observationWindowHours: number,
  observationTimestamp: number,
): Buffer {
  // 8 (discriminator) + 1 (metric_type) + 8 (cumulative) + 4 (window) + 8 (timestamp) = 29
  const data = Buffer.alloc(29);
  let offset = 0;

  TRIGGER_PAYOUT_DISCRIMINATOR.copy(data, offset);
  offset += 8;

  data.writeUInt8(metricType, offset);
  offset += 1;

  data.writeBigUInt64LE(BigInt(cumulativeValue), offset);
  offset += 8;

  data.writeUInt32LE(observationWindowHours, offset);
  offset += 4;

  data.writeBigInt64LE(BigInt(observationTimestamp), offset);

  return data;
}


// ─── Instruction Builders ───────────────────────────────────────────────────

/**
 * Builds a CreatePolicy TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. insurance_pool       (writable, PDA)
 *   1. policy_account       (writable, PDA — init)
 *   2. farmer               (read-only)
 *   3. authority             (writable, signer)
 *   4. system_program        (read-only)
 */
async function buildCreatePolicyInstruction(
  farmerPubkey: PublicKey,
  policyUuid: string,
  payoutBaseUnits: number,
  coverageType: number,
  droughtThreshold: number,
  floodThreshold: number,
  coverageDays: number,
  authority: PublicKey,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const [insurancePoolPDA] = getInsurancePoolPDA();
  const [policyPDA] = getInsurancePolicyPDA(farmerPubkey, policyUuid);

  const data = serializeCreatePolicyData(
    policyUuid,
    payoutBaseUnits,
    coverageType,
    droughtThreshold,
    floodThreshold,
    coverageDays,
  );

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: insurancePoolPDA, isSigner: false, isWritable: true },
      { pubkey: policyPDA, isSigner: false, isWritable: true },
      { pubkey: farmerPubkey, isSigner: false, isWritable: false },
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

/**
 * Builds a PayPremium TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. insurance_pool           (writable, PDA)
 *   1. insurance_pool_usdc_ata  (writable)
 *   2. policy_account           (writable, PDA)
 *   3. source_ata               (writable — farmer ATA or treasury ATA)
 *   4. source_authority          (signer — farmer or authority)
 *   5. usdc_mint                (read-only)
 *   6. token_program            (read-only)
 */
async function buildPayPremiumInstruction(
  farmerPubkey: PublicKey,
  policyUuid: string,
  premiumBaseUnits: number,
  sourceAta: PublicKey,
  sourceAuthority: PublicKey,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const usdcMint = getUsdcMint();
  const [insurancePoolPDA] = getInsurancePoolPDA();
  const [policyPDA] = getInsurancePolicyPDA(farmerPubkey, policyUuid);

  const insurancePoolAta = await getAssociatedTokenAddress(
    usdcMint,
    insurancePoolPDA,
    true, // allowOwnerOffCurve for PDA
  );

  const data = serializePayPremiumData(premiumBaseUnits);

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: insurancePoolPDA, isSigner: false, isWritable: true },
      { pubkey: insurancePoolAta, isSigner: false, isWritable: true },
      { pubkey: policyPDA, isSigner: false, isWritable: true },
      { pubkey: sourceAta, isSigner: false, isWritable: true },
      { pubkey: sourceAuthority, isSigner: true, isWritable: false },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

/**
 * Builds a TriggerPayout TransactionInstruction.
 *
 * Accounts (order matters):
 *   0. insurance_pool           (writable, PDA)
 *   1. insurance_pool_usdc_ata  (writable)
 *   2. policy_account           (writable, PDA)
 *   3. farmer                   (read-only)
 *   4. farmer_usdc_ata          (writable)
 *   5. authority                (signer — trusted oracle authority)
 *   6. usdc_mint                (read-only)
 *   7. token_program            (read-only)
 *   8. associated_token_program (read-only)
 *   9. system_program           (read-only)
 */
async function buildTriggerPayoutInstruction(
  farmerPubkey: PublicKey,
  policyUuid: string,
  metricType: number,
  cumulativeValue: number,
  observationWindowHours: number,
  observationTimestamp: number,
  authority: PublicKey,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const usdcMint = getUsdcMint();
  const [insurancePoolPDA] = getInsurancePoolPDA();
  const [policyPDA] = getInsurancePolicyPDA(farmerPubkey, policyUuid);

  const insurancePoolAta = await getAssociatedTokenAddress(
    usdcMint,
    insurancePoolPDA,
    true,
  );

  const farmerAta = await getAssociatedTokenAddress(usdcMint, farmerPubkey);

  const data = serializeTriggerPayoutData(
    metricType,
    cumulativeValue,
    observationWindowHours,
    observationTimestamp,
  );

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: insurancePoolPDA, isSigner: false, isWritable: true },
      { pubkey: insurancePoolAta, isSigner: false, isWritable: true },
      { pubkey: policyPDA, isSigner: false, isWritable: true },
      { pubkey: farmerPubkey, isSigner: false, isWritable: false },
      { pubkey: farmerAta, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}


// ─── Public Transaction Builders ────────────────────────────────────────────

/**
 * Builds an unsigned transaction containing CreatePolicy + PayPremium instructions.
 * Used for standalone purchases where the farmer signs via wallet adapter.
 *
 * The source_ata is the farmer's KAST Wallet USDC ATA.
 * The farmer is the signer for the PayPremium instruction.
 */
export async function buildStandalonePurchaseTransaction(
  farmerPubkey: PublicKey,
  policyUuid: string,
  premiumBaseUnits: number,
  payoutBaseUnits: number,
  coverageType: number,
  droughtThreshold: number,
  floodThreshold: number,
  coverageDays: number,
): Promise<Transaction> {
  const authority = getAuthorityKeypair();
  const usdcMint = getUsdcMint();
  const connection = getConnection(GENERAL_COMMITMENT);

  // Farmer's USDC ATA is the source for standalone premium payment
  const farmerAta = await getAssociatedTokenAddress(usdcMint, farmerPubkey);

  // Build CreatePolicy instruction (authority signs to create the PDA account)
  const createPolicyIx = await buildCreatePolicyInstruction(
    farmerPubkey,
    policyUuid,
    payoutBaseUnits,
    coverageType,
    droughtThreshold,
    floodThreshold,
    coverageDays,
    authority.publicKey,
  );

  // Build PayPremium instruction (farmer signs to transfer premium from their ATA)
  const payPremiumIx = await buildPayPremiumInstruction(
    farmerPubkey,
    policyUuid,
    premiumBaseUnits,
    farmerAta,
    farmerPubkey, // farmer is the source authority for standalone
  );

  const transaction = new Transaction();
  transaction.add(createPolicyIx, payPremiumIx);

  // Set recent blockhash and fee payer
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(GENERAL_COMMITMENT);
  transaction.recentBlockhash = blockhash;
  transaction.lastValidBlockHeight = lastValidBlockHeight;
  transaction.feePayer = farmerPubkey;

  // Partially sign with authority (for CreatePolicy account init)
  transaction.partialSign(authority);

  return transaction;
}

/**
 * Executes a loan-linked insurance purchase as an atomic server-side transaction.
 *
 * Includes: CreatePolicy + PayPremium (Treasury→InsurancePool) + DisburseLoan (Treasury→Farmer)
 *
 * The premium is transferred from the Treasury PDA ATA to the Insurance Pool PDA ATA.
 * The net loan amount is transferred from the Treasury PDA ATA to the farmer's ATA.
 *
 * Falls back to two sequential transactions if the combined size exceeds 1232 bytes.
 *
 * On atomic tx failure: throws with a clear error so InsuranceEngine can rollback.
 * On split-tx partial failure: returns which tx succeeded and which failed.
 */
export async function executeLoanLinkedPurchase(
  farmerPubkey: PublicKey,
  policyUuid: string,
  premiumBaseUnits: number,
  payoutBaseUnits: number,
  loanAmountBaseUnits: number,
  ipfsHash: string,
  coverageType: number,
  droughtThreshold: number,
  floodThreshold: number,
  coverageDays: number,
): Promise<{ policyTxSignature: string; loanTxSignature: string }> {
  const authority = getAuthorityKeypair();
  const connection = getConnection(PAYOUT_COMMITMENT);
  const usdcMint = getUsdcMint();
  const [treasuryPDA] = getTreasuryPDA();

  // Treasury's USDC ATA is the source for loan-linked premium payment
  const treasuryAta = await getAssociatedTokenAddress(
    usdcMint,
    treasuryPDA,
    true, // allowOwnerOffCurve for PDA
  );

  // Build insurance instructions
  const createPolicyIx = await buildCreatePolicyInstruction(
    farmerPubkey,
    policyUuid,
    payoutBaseUnits,
    coverageType,
    droughtThreshold,
    floodThreshold,
    coverageDays,
    authority.publicKey,
  );

  const payPremiumIx = await buildPayPremiumInstruction(
    farmerPubkey,
    policyUuid,
    premiumBaseUnits,
    treasuryAta,
    treasuryPDA, // Treasury PDA is the source authority for loan-linked
  );

  // Build DisburseLoan instruction using the existing solana.ts pattern
  // Import the disburseLoan function from solana.ts would create a circular
  // dependency, so we build the instruction manually here.
  const disburseLoanIx = await buildDisburseLoanInstruction(
    farmerPubkey,
    loanAmountBaseUnits,
    ipfsHash,
    authority.publicKey,
  );

  // Try single atomic transaction first
  const atomicTx = new Transaction();
  atomicTx.add(createPolicyIx, payPremiumIx, disburseLoanIx);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(PAYOUT_COMMITMENT);
  atomicTx.recentBlockhash = blockhash;
  atomicTx.lastValidBlockHeight = lastValidBlockHeight;
  atomicTx.feePayer = authority.publicKey;

  // Check serialized size
  atomicTx.sign(authority);
  const serializedSize = atomicTx.serialize().length;

  if (serializedSize <= SOLANA_TX_SIZE_LIMIT) {
    // Atomic transaction fits — submit it
    try {
      const txSignature = await connection.sendRawTransaction(
        atomicTx.serialize(),
        { skipPreflight: false },
      );

      await connection.confirmTransaction(
        { signature: txSignature, blockhash, lastValidBlockHeight },
        PAYOUT_COMMITMENT,
      );

      return { policyTxSignature: txSignature, loanTxSignature: txSignature };
    } catch (err) {
      throw new Error(
        `Atomic loan-linked insurance transaction failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // Fallback: split into two sequential transactions
  return await executeSplitTransactions(
    createPolicyIx,
    payPremiumIx,
    disburseLoanIx,
    authority,
    connection,
  );
}

/**
 * Executes two sequential transactions when the atomic transaction exceeds
 * the Solana size limit.
 *
 * Tx1: CreatePolicy + PayPremium (insurance setup)
 * Tx2: DisburseLoan (net loan amount to farmer)
 *
 * Returns which tx succeeded/failed for InsuranceEngine error handling.
 */
async function executeSplitTransactions(
  createPolicyIx: TransactionInstruction,
  payPremiumIx: TransactionInstruction,
  disburseLoanIx: TransactionInstruction,
  authority: Keypair,
  connection: Connection,
): Promise<{ policyTxSignature: string; loanTxSignature: string }> {
  // Tx1: CreatePolicy + PayPremium
  const tx1 = new Transaction();
  tx1.add(createPolicyIx, payPremiumIx);

  const { blockhash: bh1, lastValidBlockHeight: lvbh1 } =
    await connection.getLatestBlockhash(PAYOUT_COMMITMENT);
  tx1.recentBlockhash = bh1;
  tx1.lastValidBlockHeight = lvbh1;
  tx1.feePayer = authority.publicKey;
  tx1.sign(authority);

  let policyTxSignature: string;
  try {
    policyTxSignature = await connection.sendRawTransaction(tx1.serialize(), {
      skipPreflight: false,
    });
    await connection.confirmTransaction(
      { signature: policyTxSignature, blockhash: bh1, lastValidBlockHeight: lvbh1 },
      PAYOUT_COMMITMENT,
    );
  } catch (err) {
    throw new Error(
      `Split tx1 (CreatePolicy + PayPremium) failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // Tx2: DisburseLoan
  const tx2 = new Transaction();
  tx2.add(disburseLoanIx);

  const { blockhash: bh2, lastValidBlockHeight: lvbh2 } =
    await connection.getLatestBlockhash(PAYOUT_COMMITMENT);
  tx2.recentBlockhash = bh2;
  tx2.lastValidBlockHeight = lvbh2;
  tx2.feePayer = authority.publicKey;
  tx2.sign(authority);

  let loanTxSignature: string;
  try {
    loanTxSignature = await connection.sendRawTransaction(tx2.serialize(), {
      skipPreflight: false,
    });
    await connection.confirmTransaction(
      { signature: loanTxSignature, blockhash: bh2, lastValidBlockHeight: lvbh2 },
      PAYOUT_COMMITMENT,
    );
  } catch (err) {
    // Partial failure: tx1 succeeded but tx2 failed
    throw new PartialTransactionError(
      `Split tx2 (DisburseLoan) failed after tx1 succeeded: ${err instanceof Error ? err.message : String(err)}`,
      policyTxSignature,
    );
  }

  return { policyTxSignature, loanTxSignature };
}

/**
 * Custom error for partial transaction failures in split-tx mode.
 * Carries the successful tx signature so InsuranceEngine can set appropriate state.
 */
export class PartialTransactionError extends Error {
  public readonly succeededTxSignature: string;

  constructor(message: string, succeededTxSignature: string) {
    super(message);
    this.name = "PartialTransactionError";
    this.succeededTxSignature = succeededTxSignature;
  }
}


// ─── Payout Submission ──────────────────────────────────────────────────────

/**
 * Submits a TriggerPayout instruction signed by the authority.
 * Transfers payout USDC from Insurance Pool PDA to farmer's ATA.
 *
 * Uses 'finalized' commitment to prevent chain fork issues.
 *
 * @returns The transaction signature.
 */
export async function submitTriggerPayout(
  farmerPubkey: PublicKey,
  policyUuid: string,
  metricType: number,
  cumulativeValue: number,
  observationWindowHours: number,
  observationTimestamp: number,
  payoutBaseUnits: number,
): Promise<string> {
  const authority = getAuthorityKeypair();
  const connection = getConnection(PAYOUT_COMMITMENT);

  const triggerPayoutIx = await buildTriggerPayoutInstruction(
    farmerPubkey,
    policyUuid,
    metricType,
    cumulativeValue,
    observationWindowHours,
    observationTimestamp,
    authority.publicKey,
  );

  const transaction = new Transaction();
  transaction.add(triggerPayoutIx);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash(PAYOUT_COMMITMENT);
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
    PAYOUT_COMMITMENT,
  );

  return txSignature;
}

/**
 * Submits a TriggerPayout with retry logic.
 * Retries up to 3 times with exponential backoff (10s, 20s, 40s)
 * using PAYOUT_RETRY_CONFIG from shared constants.
 *
 * @returns The transaction signature on success.
 * @throws The last error if all retries are exhausted.
 */
export async function submitPayoutWithRetry(
  farmerPubkey: PublicKey,
  policyUuid: string,
  metricType: number,
  cumulativeValue: number,
  observationWindowHours: number,
  observationTimestamp: number,
  payoutBaseUnits: number,
): Promise<string> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < PAYOUT_RETRY_CONFIG.attempts; attempt++) {
    try {
      const txSignature = await submitTriggerPayout(
        farmerPubkey,
        policyUuid,
        metricType,
        cumulativeValue,
        observationWindowHours,
        observationTimestamp,
        payoutBaseUnits,
      );
      return txSignature;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.error(
        `[insurance-solana] Payout attempt ${attempt + 1}/${PAYOUT_RETRY_CONFIG.attempts} failed for policy ${policyUuid}: ${lastError.message}`,
      );

      // Don't sleep after the last attempt
      if (attempt < PAYOUT_RETRY_CONFIG.attempts - 1) {
        const delayMs =
          PAYOUT_RETRY_CONFIG.baseDelayMs *
          PAYOUT_RETRY_CONFIG.multiplier ** attempt;
        await sleep(delayMs);
      }
    }
  }

  throw lastError ?? new Error("All payout retry attempts exhausted");
}

// ─── DisburseLoan Instruction Builder (for loan-linked flow) ────────────────
//
// Built manually to avoid circular dependency with solana.ts.
// Uses the same account layout and discriminator as the existing DisburseLoan
// instruction in the KisanSet program.
//

/** DisburseLoan discriminator from existing IDL */
const DISBURSE_LOAN_DISCRIMINATOR = Buffer.from([
  50, 132, 71, 116, 217, 171, 26, 169,
]);

/**
 * Builds a DisburseLoan TransactionInstruction for the loan-linked flow.
 * Mirrors the account layout from the existing KisanSet program.
 */
async function buildDisburseLoanInstruction(
  farmerPubkey: PublicKey,
  amountBaseUnits: number,
  ipfsHash: string,
  authorityPubkey: PublicKey,
): Promise<TransactionInstruction> {
  const programId = getProgramId();
  const usdcMint = getUsdcMint();
  const [treasuryPDA] = getTreasuryPDA();

  const treasuryAta = await getAssociatedTokenAddress(
    usdcMint,
    treasuryPDA,
    true,
  );
  const farmerAta = await getAssociatedTokenAddress(usdcMint, farmerPubkey);

  // Derive LoanAccount PDA using the same seeds as the existing program:
  // [b"loan", farmer_pubkey, sha256(ipfs_hash)[..32]]
  const { createHash } = await import("crypto");
  const ipfsHashBytes = createHash("sha256")
    .update(ipfsHash)
    .digest()
    .slice(0, 32);

  const [loanAccountPDA] = PublicKey.findProgramAddressSync(
    [Buffer.from("loan"), farmerPubkey.toBuffer(), ipfsHashBytes],
    programId,
  );

  // Serialize instruction data: discriminator + amount (u64 LE) + ipfs_hash (Borsh string: 4-byte len + bytes)
  const ipfsHashBuf = Buffer.from(ipfsHash, "utf-8");
  const data = Buffer.alloc(8 + 8 + 4 + ipfsHashBuf.length);
  let offset = 0;

  DISBURSE_LOAN_DISCRIMINATOR.copy(data, offset);
  offset += 8;

  data.writeBigUInt64LE(BigInt(amountBaseUnits), offset);
  offset += 8;

  data.writeUInt32LE(ipfsHashBuf.length, offset);
  offset += 4;

  ipfsHashBuf.copy(data, offset);

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: treasuryPDA, isSigner: false, isWritable: true },
      { pubkey: treasuryAta, isSigner: false, isWritable: true },
      { pubkey: farmerPubkey, isSigner: false, isWritable: false },
      { pubkey: farmerAta, isSigner: false, isWritable: true },
      { pubkey: loanAccountPDA, isSigner: false, isWritable: true },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: authorityPubkey, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}