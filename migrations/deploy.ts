/**
 * KisanSet Smart Contract Deployment Script
 *
 * Deploys the KisanSet Anchor program and calls the Initialize instruction
 * to set up the Treasury PDA and its USDC Associated Token Account.
 *
 * Usage:
 *   npx ts-node migrations/deploy.ts
 *   npx ts-node migrations/deploy.ts --dry-run
 *
 * Environment variables required:
 *   SOLANA_AUTHORITY_KEYPAIR - Base58-encoded authority keypair
 *   NEXT_PUBLIC_SOLANA_NETWORK - Target network (devnet, mainnet-beta, localnet)
 *   NEXT_PUBLIC_SOLANA_RPC_URL - Solana RPC endpoint URL
 *   NEXT_PUBLIC_KAST_PROGRAM_ID - Deployed program ID
 */

import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
} from "@solana/web3.js";
import {
  getAssociatedTokenAddress,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { AnchorProvider, Program, Idl, web3 } from "@coral-xyz/anchor";
import NodeWallet from "@coral-xyz/anchor/dist/cjs/nodewallet";
import bs58 from "bs58";

// ─── Configuration ──────────────────────────────────────────────────────────

const isDryRun = process.argv.includes("--dry-run");

function getEnvOrThrow(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

// ─── Minimal IDL for Initialize instruction ─────────────────────────────────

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
      name: "initializeHarvestPool",
      discriminator: [48, 120, 210, 178, 49, 163, 218, 56],
      accounts: [
        { name: "harvestEscrowPool", writable: true, pda: { seeds: [{ kind: "const", value: [104, 97, 114, 118, 101, 115, 116, 95, 101, 115, 99, 114, 111, 119, 95, 112, 111, 111, 108] }] } },
        { name: "harvestPoolUsdcAta", writable: true },
        { name: "usdcMint" },
        { name: "authority", writable: true, signer: true },
        { name: "systemProgram", address: "11111111111111111111111111111111" },
        { name: "tokenProgram", address: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
        { name: "associatedTokenProgram", address: "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" },
        { name: "rent", address: "SysvarRent111111111111111111111111111111111" },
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
      name: "HarvestEscrowPool",
      discriminator: [142, 49, 166, 242, 50, 66, 97, 193],
    },
  ],
  errors: [],
  types: [],
};

// ─── USDC Mint Addresses ────────────────────────────────────────────────────

function getUsdcMint(network: string): PublicKey {
  if (network === "mainnet-beta") {
    return new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  }
  // Devnet USDC (Circle's devnet USDC)
  return new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
}

// ─── Main Deployment ────────────────────────────────────────────────────────

async function main() {
  console.log("╔══════════════════════════════════════════════╗");
  console.log("║       KisanSet Smart Contract Deployment     ║");
  console.log("╚══════════════════════════════════════════════╝");
  console.log();

  if (isDryRun) {
    console.log("🔍 DRY RUN MODE — transaction will be simulated but not submitted\n");
  }

  // Load configuration
  const network = getEnvOrThrow("NEXT_PUBLIC_SOLANA_NETWORK");
  const rpcUrl = getEnvOrThrow("NEXT_PUBLIC_SOLANA_RPC_URL");
  const programIdStr = getEnvOrThrow("NEXT_PUBLIC_KAST_PROGRAM_ID");
  const authorityKeypairStr = getEnvOrThrow("SOLANA_AUTHORITY_KEYPAIR");

  const programId = new PublicKey(programIdStr);
  const authorityKeypair = Keypair.fromSecretKey(bs58.decode(authorityKeypairStr));
  const usdcMint = getUsdcMint(network);

  console.log(`Network:      ${network}`);
  console.log(`RPC URL:      ${rpcUrl}`);
  console.log(`Program ID:   ${programId.toBase58()}`);
  console.log(`Authority:    ${authorityKeypair.publicKey.toBase58()}`);
  console.log(`USDC Mint:    ${usdcMint.toBase58()}`);
  console.log();

  // Create connection and provider
  const connection = new Connection(rpcUrl, "confirmed");

  const wallet = new NodeWallet(authorityKeypair);

  const provider = new AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });

  // Build IDL with actual program ID
  const idl = { ...KISANSET_IDL, address: programId.toBase58() };
  const program = new Program(idl, provider);

  // Derive Treasury PDA
  const [treasuryPDA, treasuryBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("treasury")],
    programId
  );
  console.log(`Treasury PDA: ${treasuryPDA.toBase58()} (bump: ${treasuryBump})`);

  // Derive Treasury USDC ATA
  const treasuryUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    treasuryPDA,
    true // allowOwnerOffCurve for PDA
  );
  console.log(`Treasury ATA: ${treasuryUsdcAta.toBase58()}`);
  console.log();

  // Check if Treasury already exists
  const treasuryAccountInfo = await connection.getAccountInfo(treasuryPDA);
  if (treasuryAccountInfo) {
    console.log("⚠️  Treasury PDA already exists. Initialize has already been called.");
    console.log("    Skipping Treasury initialization to avoid AccountAlreadyInUse error.");
  } else {
    // Check authority balance
    const balance = await connection.getBalance(authorityKeypair.publicKey);
    console.log(`Authority SOL balance: ${balance / 1e9} SOL`);
    if (balance < 0.01 * 1e9) {
      console.error("❌ Insufficient SOL balance. Need at least 0.01 SOL for rent and fees.");
      process.exit(1);
    }

    // Build Initialize instruction
    console.log("📝 Building Initialize instruction...");

    if (isDryRun) {
      // Simulate the transaction
      console.log("🔍 Simulating transaction...");
      try {
        const tx = await program.methods
          .initialize()
          .accounts({
            treasury: treasuryPDA,
            treasuryUsdcAta,
            usdcMint,
            authority: authorityKeypair.publicKey,
            systemProgram: SystemProgram.programId,
            tokenProgram: TOKEN_PROGRAM_ID,
            associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
            rent: SYSVAR_RENT_PUBKEY,
          })
          .transaction();

        tx.feePayer = authorityKeypair.publicKey;
        tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;

        const simulation = await connection.simulateTransaction(tx);
        if (simulation.value.err) {
          console.error("❌ Simulation failed:", JSON.stringify(simulation.value.err));
          console.error("   Logs:", simulation.value.logs?.join("\n   "));
          process.exit(1);
        }
        console.log("✅ Simulation succeeded!");
        console.log("   Compute units consumed:", simulation.value.unitsConsumed);
        console.log("   Logs:");
        simulation.value.logs?.forEach((log) => console.log(`     ${log}`));
      } catch (error) {
        console.error("❌ Simulation error:", error);
        process.exit(1);
      }
    } else {
      // Submit the transaction
      console.log("🚀 Submitting Initialize transaction...");
      try {
        const txSignature = await program.methods
          .initialize()
          .accounts({
            treasury: treasuryPDA,
            treasuryUsdcAta,
            usdcMint,
            authority: authorityKeypair.publicKey,
            systemProgram: SystemProgram.programId,
            tokenProgram: TOKEN_PROGRAM_ID,
            associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
            rent: SYSVAR_RENT_PUBKEY,
          })
          .signers([authorityKeypair])
          .rpc();

        console.log("✅ Initialize transaction confirmed!");
        console.log(`   Signature: ${txSignature}`);
        console.log(`   Explorer:  https://explorer.solana.com/tx/${txSignature}?cluster=${network}`);
      } catch (error) {
        console.error("❌ Initialize transaction failed:", error);
        process.exit(1);
      }
    }
  }

  // ─── InitializeHarvestPool ──────────────────────────────────────────────────

  console.log();
  console.log("─── Harvest Escrow Pool ───");
  console.log();

  // Derive HarvestEscrowPool PDA
  const [harvestPoolPDA, harvestPoolBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("harvest_escrow_pool")],
    programId
  );
  console.log(`HarvestEscrowPool PDA: ${harvestPoolPDA.toBase58()} (bump: ${harvestPoolBump})`);

  // Derive HarvestEscrowPool USDC ATA
  const harvestPoolUsdcAta = await getAssociatedTokenAddress(
    usdcMint,
    harvestPoolPDA,
    true // allowOwnerOffCurve for PDA
  );
  console.log(`HarvestPool ATA:       ${harvestPoolUsdcAta.toBase58()}`);
  console.log();

  // Check if HarvestEscrowPool already exists
  const harvestPoolAccountInfo = await connection.getAccountInfo(harvestPoolPDA);
  if (harvestPoolAccountInfo) {
    console.log("⚠️  HarvestEscrowPool already initialized, skipping.");
  } else {
    // Check authority balance for harvest pool init
    const harvestBalance = await connection.getBalance(authorityKeypair.publicKey);
    if (harvestBalance < 0.01 * 1e9) {
      console.error("❌ Insufficient SOL balance for HarvestPool init. Need at least 0.01 SOL.");
      process.exit(1);
    }

    console.log("📝 Building InitializeHarvestPool instruction...");

    if (isDryRun) {
      console.log("🔍 Simulating InitializeHarvestPool transaction...");
      try {
        const tx = await program.methods
          .initializeHarvestPool()
          .accounts({
            harvestEscrowPool: harvestPoolPDA,
            harvestPoolUsdcAta,
            usdcMint,
            authority: authorityKeypair.publicKey,
            systemProgram: SystemProgram.programId,
            tokenProgram: TOKEN_PROGRAM_ID,
            associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
            rent: SYSVAR_RENT_PUBKEY,
          })
          .transaction();

        tx.feePayer = authorityKeypair.publicKey;
        tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;

        const simulation = await connection.simulateTransaction(tx);
        if (simulation.value.err) {
          console.error("❌ HarvestPool simulation failed:", JSON.stringify(simulation.value.err));
          console.error("   Logs:", simulation.value.logs?.join("\n   "));
          process.exit(1);
        }
        console.log("✅ HarvestPool simulation succeeded!");
        console.log("   Compute units consumed:", simulation.value.unitsConsumed);
        console.log("   Logs:");
        simulation.value.logs?.forEach((log) => console.log(`     ${log}`));
      } catch (error) {
        console.error("❌ HarvestPool simulation error:", error);
        process.exit(1);
      }
    } else {
      console.log("🚀 Submitting InitializeHarvestPool transaction...");
      try {
        const txSignature = await program.methods
          .initializeHarvestPool()
          .accounts({
            harvestEscrowPool: harvestPoolPDA,
            harvestPoolUsdcAta,
            usdcMint,
            authority: authorityKeypair.publicKey,
            systemProgram: SystemProgram.programId,
            tokenProgram: TOKEN_PROGRAM_ID,
            associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
            rent: SYSVAR_RENT_PUBKEY,
          })
          .signers([authorityKeypair])
          .rpc();

        console.log("✅ InitializeHarvestPool transaction confirmed!");
        console.log(`   Signature: ${txSignature}`);
        console.log(`   Explorer:  https://explorer.solana.com/tx/${txSignature}?cluster=${network}`);
      } catch (error) {
        console.error("❌ InitializeHarvestPool transaction failed:", error);
        process.exit(1);
      }
    }
  }

  console.log();
  console.log("🎉 Deployment complete!");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
