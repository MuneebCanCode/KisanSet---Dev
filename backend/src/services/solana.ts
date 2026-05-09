/**
 * Solana client utilities for KisanSet smart contract interactions.
 * Provides helpers for PDA derivation, loan disbursement, and repayment.
 */

import {
  Connection,
  Keypair,
  PublicKey,
} from "@solana/web3.js";
import {
  getAssociatedTokenAddress,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { AnchorProvider, Program, BN, Idl, web3 } from "@coral-xyz/anchor";
import NodeWallet from "@coral-xyz/anchor/dist/cjs/nodewallet";
import bs58 from "bs58";
import { createHash } from "crypto";

// ─── IDL (minimal inline IDL for client-side instruction building) ──────────

/**
 * Minimal IDL for the KisanSet program.
 * This allows the Anchor client to build instructions without a full IDL file.
 */
const KISANSET_IDL: Idl = {
  address: "",
  metadata: {
    name: "kisanset",
    version: "0.1.0",
    spec: "0.1.0",
  },
  instructions: [
    {
      name: "initialize",
      discriminator: [175, 175, 109, 31, 13, 152, 155, 237],
      accounts: [
        { name: "treasury", writable: true, pda: { seeds: [{ kind: "const", value: [116, 114, 101, 97, 115, 117, 114, 121] }] } },
        { name: "treasuryUsdcAta", writable: true },
        { name: "usdcMint" },
        { name: "authority", writable: true, signer: true },
        { name: "systemProgram", address: "11111111111111111111111111111111" },
        { name: "tokenProgram", address: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
        { name: "associatedTokenProgram", address: "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" },
        { name: "rent", address: "SysvarRent111111111111111111111111111111111" },
      ],
      args: [],
    },
    {
      name: "disburseLoan",
      discriminator: [50, 132, 71, 116, 217, 171, 26, 169],
      accounts: [
        { name: "treasury", writable: true, pda: { seeds: [{ kind: "const", value: [116, 114, 101, 97, 115, 117, 114, 121] }] } },
        { name: "treasuryUsdcAta", writable: true },
        { name: "farmer" },
        { name: "farmerUsdcAta", writable: true },
        { name: "loanAccount", writable: true },
        { name: "usdcMint" },
        { name: "authority", writable: true, signer: true },
        { name: "systemProgram", address: "11111111111111111111111111111111" },
        { name: "tokenProgram", address: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
        { name: "associatedTokenProgram", address: "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" },
        { name: "rent", address: "SysvarRent111111111111111111111111111111111" },
      ],
      args: [
        { name: "amount", type: "u64" },
        { name: "ipfsHash", type: "string" },
      ],
    },
    {
      name: "markRepaid",
      discriminator: [178, 44, 224, 249, 133, 36, 34, 184],
      accounts: [
        { name: "treasury", pda: { seeds: [{ kind: "const", value: [116, 114, 101, 97, 115, 117, 114, 121] }] } },
        { name: "loanAccount", writable: true },
        { name: "farmer" },
        { name: "authority", signer: true },
      ],
      args: [],
    },
  ],
  accounts: [
    {
      name: "Treasury",
      discriminator: [238, 239, 123, 238, 32, 98, 87, 80],
    },
    {
      name: "LoanAccount",
      discriminator: [21, 32, 208, 14, 208, 42, 186, 117],
    },
  ],
  errors: [
    { code: 6000, name: "InvalidLoanAmount", msg: "Loan amount must be between 10 and 500 USDC" },
    { code: 6001, name: "InsufficientTreasuryFunds", msg: "Insufficient treasury funds" },
    { code: 6002, name: "FarmerMismatch", msg: "Farmer public key mismatch" },
    { code: 6003, name: "LoanNotActive", msg: "Loan is not in Active status" },
  ],
  types: [],
};

// ─── Connection & Keypair Helpers ───────────────────────────────────────────

/**
 * Get a Solana connection using the configured RPC URL.
 */
export function getConnection(): Connection {
  const rpcUrl = process.env.SOLANA_RPC_URL;
  if (!rpcUrl) {
    throw new Error("SOLANA_RPC_URL environment variable is not set");
  }
  return new Connection(rpcUrl, "confirmed");
}

/**
 * Get the authority keypair from the SOLANA_AUTHORITY_KEYPAIR env var.
 * The keypair is stored as a base58-encoded secret key.
 */
export function getAuthorityKeypair(): Keypair {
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
 * Derive the Treasury PDA address.
 * Seeds: [b"treasury"]
 */
export function getTreasuryPDA(): [PublicKey, number] {
  const programId = getProgramId();
  return PublicKey.findProgramAddressSync(
    [Buffer.from("treasury")],
    programId
  );
}

/**
 * Derive the LoanAccount PDA address for a specific farmer and IPFS hash.
 * Seeds: [b"loan", farmer_pubkey, sha256(ipfs_hash)[..32]]
 */
export function getLoanAccountPDA(
  farmer: PublicKey,
  ipfsHash: string
): [PublicKey, number] {
  const programId = getProgramId();
  const ipfsHashBytes = createHash("sha256")
    .update(ipfsHash)
    .digest()
    .slice(0, 32);

  return PublicKey.findProgramAddressSync(
    [Buffer.from("loan"), farmer.toBuffer(), ipfsHashBytes],
    programId
  );
}

// ─── Program Client Helpers ─────────────────────────────────────────────────

/**
 * Create an Anchor Program instance for the KisanSet program.
 */
function getProgram(): Program {
  const connection = getConnection();
  const authority = getAuthorityKeypair();
  const programId = getProgramId();

  const wallet = new NodeWallet(authority);

  const provider = new AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });

  const idl = { ...KISANSET_IDL, address: programId.toBase58() };

  return new Program(idl, provider);
}

// ─── Instruction Builders ───────────────────────────────────────────────────

/**
 * Submit a DisburseLoan instruction to the KisanSet smart contract.
 */
export async function disburseLoan(
  farmerWallet: string,
  amountBaseUnits: number,
  ipfsHash: string
): Promise<string> {
  const program = getProgram();
  const authority = getAuthorityKeypair();
  const farmer = new PublicKey(farmerWallet);
  const usdcMint = getUsdcMint();

  const [treasuryPDA] = getTreasuryPDA();
  const [loanAccountPDA] = getLoanAccountPDA(farmer, ipfsHash);

  const treasuryUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    treasuryPDA,
    true
  );
  const farmerUsdcAta = await getAssociatedTokenAddress(usdcMint, farmer);

  const txSignature = await program.methods
    .disburseLoan(new BN(amountBaseUnits), ipfsHash)
    .accounts({
      treasury: treasuryPDA,
      treasuryUsdcAta,
      farmer,
      farmerUsdcAta,
      loanAccount: loanAccountPDA,
      usdcMint,
      authority: authority.publicKey,
      systemProgram: web3.SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      rent: web3.SYSVAR_RENT_PUBKEY,
    })
    .signers([authority])
    .rpc();

  return txSignature;
}

/**
 * Submit a MarkRepaid instruction to the KisanSet smart contract.
 */
export async function markRepaid(
  farmerWallet: string,
  loanAccountAddress: string
): Promise<void> {
  const program = getProgram();
  const authority = getAuthorityKeypair();
  const farmer = new PublicKey(farmerWallet);
  const loanAccount = new PublicKey(loanAccountAddress);

  const [treasuryPDA] = getTreasuryPDA();

  await program.methods
    .markRepaid()
    .accounts({
      treasury: treasuryPDA,
      loanAccount,
      farmer,
      authority: authority.publicKey,
    })
    .signers([authority])
    .rpc();
}
