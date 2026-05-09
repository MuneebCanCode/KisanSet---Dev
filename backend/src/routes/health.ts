import { Router } from "express";
import { isEnvValid, validateEnv } from "../lib/env.js";
import { LOW_INSURANCE_POOL_THRESHOLD_USDC } from "@kisanset/shared/constants.js";
import { getInsurancePoolPDA } from "../services/insurance-solana.js";
import { getAssociatedTokenAddress } from "@solana/spl-token";
import { Connection, PublicKey } from "@solana/web3.js";
import { createServiceRoleClient } from "../lib/supabase.js";
import { getEscrowBalance } from "../services/harvest-solana.js";

const router = Router();

router.get("/health", async (_req, res) => {
  const healthy = isEnvValid();

  if (!healthy) {
    try {
      validateEnv();
    } catch (error) {
      console.error("[health] Environment check failed:", error);
    }

    res.status(500).json({ healthy: false });
    return;
  }

  // Attempt to query insurance pool balance
  let insurance_pool_balance: number | null = null;
  let insurance_pool_low = false;

  try {
    const rpcUrl = process.env.SOLANA_RPC_URL;
    if (rpcUrl) {
      const connection = new Connection(rpcUrl, "confirmed");
      const [poolPDA] = getInsurancePoolPDA();

      const network = process.env.SOLANA_NETWORK || "devnet";
      const usdcMint = network === "mainnet-beta"
        ? new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")
        : new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");

      const poolAta = await getAssociatedTokenAddress(usdcMint, poolPDA, true);
      const balance = await connection.getTokenAccountBalance(poolAta);
      insurance_pool_balance = balance.value.uiAmount ?? 0;
      insurance_pool_low = insurance_pool_balance < LOW_INSURANCE_POOL_THRESHOLD_USDC;

      if (insurance_pool_low) {
        console.error(
          `[health] CRITICAL: Insurance pool balance low: ${insurance_pool_balance} USDC (threshold: ${LOW_INSURANCE_POOL_THRESHOLD_USDC} USDC)`,
        );
      }
    }
  } catch {
    // Pool may not be initialized yet — not a health failure
    insurance_pool_balance = null;
  }

  // ─── Harvest Tokenization Health ──────────────────────────────────────────

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type AnySupabaseClient = any;

  let harvest_tokenization: {
    active_offerings_count: number | null;
    pending_settlements_count: number | null;
    review_required_count: number | null;
    escrow_discrepancy_detected: boolean;
    harvest_escrow_total_usdc: number | null;
    warning: string | null;
    system_paused: boolean;
  } = {
    active_offerings_count: null,
    pending_settlements_count: null,
    review_required_count: null,
    escrow_discrepancy_detected: false,
    harvest_escrow_total_usdc: null,
    warning: null,
    system_paused: process.env.HARVEST_SYSTEM_PAUSED === "true",
  };

  try {
    const serviceClient = createServiceRoleClient();

    // Active offerings count (status IN open, funded, closed)
    const { count: activeCount } = await (serviceClient as AnySupabaseClient)
      .from("harvest_offerings")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "funded", "closed"]);

    harvest_tokenization.active_offerings_count = activeCount ?? 0;

    // Pending settlements count (status 'pending')
    const { count: pendingCount } = await (serviceClient as AnySupabaseClient)
      .from("harvest_settlements")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");

    harvest_tokenization.pending_settlements_count = pendingCount ?? 0;

    // Review required count
    const { count: reviewCount } = await (serviceClient as AnySupabaseClient)
      .from("harvest_settlements")
      .select("id", { count: "exact", head: true })
      .eq("status", "review_required");

    harvest_tokenization.review_required_count = reviewCount ?? 0;

    if ((reviewCount ?? 0) > 0) {
      harvest_tokenization.warning = `${reviewCount} settlement(s) require operator review`;
    }

    // Escrow discrepancy detection — check most recent reconciliation log
    const { data: recentReconciliation } = await (serviceClient as AnySupabaseClient)
      .from("harvest_tx_log")
      .select("error_details")
      .eq("tx_type", "status_change")
      .ilike("error_details", "%reconcil%discrepanc%")
      .order("submitted_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    harvest_tokenization.escrow_discrepancy_detected = !!recentReconciliation;

    // Harvest escrow total USDC — sum on-chain balances for active offerings
    const { data: activeOfferings } = await (serviceClient as AnySupabaseClient)
      .from("harvest_offerings")
      .select("id, escrow_pda_address")
      .in("status", ["open", "funded", "closed", "settling"]);

    if (activeOfferings && activeOfferings.length > 0) {
      let totalEscrow = 0;
      let staleData = false;

      for (const offering of activeOfferings) {
        try {
          if (offering.escrow_pda_address) {
            const balance = await getEscrowBalance(offering.id);
            totalEscrow += balance;
          }
        } catch {
          staleData = true;
        }
      }

      harvest_tokenization.harvest_escrow_total_usdc = totalEscrow;

      if (staleData && !harvest_tokenization.warning) {
        harvest_tokenization.warning = "Some escrow balances could not be fetched (stale data)";
      }
    } else {
      harvest_tokenization.harvest_escrow_total_usdc = 0;
    }
  } catch {
    // Harvest tables may not exist yet — not a health failure
  }

  res.status(200).json({
    healthy: true,
    insurance_pool_balance,
    insurance_pool_low,
    harvest_tokenization,
  });
});

export default router;
