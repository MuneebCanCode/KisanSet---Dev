/**
 * Insurance policy CRUD endpoints.
 *
 * Requirements: 10.1–10.11, 14.1–14.6
 */

import { Router } from "express";
import { requireAuth } from "../services/auth.js";
import { requireCronSecret } from "../lib/cron-auth.js";
import { generalLimiter, mutationLimiter, premiumLimiter } from "../lib/rate-limit.js";
import { insuranceLogger } from "../lib/insurance-logger.js";
import { validateEnv } from "../lib/env.js";
import { createServiceRoleClient } from "../lib/supabase.js";
import {
  calculatePremiumSchema,
  purchaseLoanInsuranceSchema,
  purchaseStandaloneInsuranceSchema,
  activateInsuranceSchema,
} from "../lib/schemas.js";
import { calculatePremium } from "../services/premium.js";
import {
  createLoanLinkedPolicy,
  createStandalonePolicy,
  activatePolicy,
  cancelPolicy,
  getPolicyDetail,
  getWeatherForPolicy,
  expirePolicies,
  handleLoanLinkedFailure,
} from "../services/insurance.js";
import {
  executeLoanLinkedPurchase,
  buildStandalonePurchaseTransaction,
  PartialTransactionError,
} from "../services/insurance-solana.js";
import {
  evaluateTriggers,
  retryFailedPayouts,
  reconcileChainState,
} from "../services/trigger-evaluator.js";
import { usdcToBaseUnits } from "@kisanset/shared/constants.js";
import { PublicKey } from "@solana/web3.js";

const router = Router();

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase generic mismatch between createClient and createServiceRoleClient
type AnySupabaseClient = any;

// ─── POST /api/insurance/calculate-premium ───────────────────────────────────

router.post("/insurance/calculate-premium", premiumLimiter, requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = calculatePremiumSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { coverage_type, coverage_days, payout_amount_usdc, land_plot_index } = parsed.data;
  const serviceClient = createServiceRoleClient();

  // Look up farmer's land plot GPS + crop_type
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id, land_plots")
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  const landPlots = farmer.land_plots as Array<{ center_lat: number; center_lng: number; crop_type: string }>;
  if (!landPlots || land_plot_index >= landPlots.length) {
    res.status(422).json({ error: "Invalid land_plot_index" });
    return;
  }

  const plot = landPlots[land_plot_index];

  const result = calculatePremium({
    coverage_type,
    coverage_days,
    payout_amount_usdc,
    crop_type: plot.crop_type,
    lat: plot.center_lat,
    lng: plot.center_lng,
  });

  insuranceLogger.info({
    operation: "calculate_premium",
    farmerId: farmer.id,
    premium: result.premium_amount_usdc,
    coverage_type,
    coverage_days,
    payout_amount_usdc,
  });

  res.status(200).json(result);
});

// ─── POST /api/insurance/purchase/loan ───────────────────────────────────────

router.post("/insurance/purchase/loan", mutationLimiter, requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = purchaseLoanInsuranceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const body = parsed.data;
  const serviceClient = createServiceRoleClient();

  // Verify farmer
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id, kast_wallet_address, land_plots")
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(403).json({ error: "Farmer not found or does not belong to authenticated user" });
    return;
  }

  const landPlots = farmer.land_plots as Array<{ center_lat: number; center_lng: number; crop_type: string }>;
  if (!landPlots || body.land_plot_index >= landPlots.length) {
    res.status(422).json({ error: "Invalid land_plot_index" });
    return;
  }

  // Verify loan exists, belongs to farmer, and is disbursed
  const { data: loan, error: loanError } = await serviceClient
    .from("loans")
    .select("id, farmer_id, amount_usdc, status, verification_session_id")
    .eq("id", body.loan_id)
    .eq("farmer_id", farmer.id)
    .single();

  if (loanError || !loan) {
    res.status(404).json({ error: "Loan not found or does not belong to farmer" });
    return;
  }

  if (loan.status !== "disbursed") {
    res.status(422).json({ error: "Loan must be disbursed to add insurance" });
    return;
  }

  const plot = landPlots[body.land_plot_index];

  try {
    const { policyId } = await createLoanLinkedPolicy(
      {
        farmer_id: farmer.id,
        loan_id: body.loan_id,
        land_plot_index: body.land_plot_index,
        coverage_type: body.coverage_type,
        coverage_days: body.coverage_days,
        payout_amount_usdc: body.payout_amount_usdc,
        premium_amount_usdc: body.premium_amount_usdc,
        lat: plot.center_lat,
        lng: plot.center_lng,
        idempotency_key: body.idempotency_key,
      },
      serviceClient as AnySupabaseClient,
    );

    insuranceLogger.info({
      operation: "purchase_loan_linked",
      policyId,
      farmerId: farmer.id,
      loanId: body.loan_id,
      type: "loan_linked",
    });

    // Return 202 immediately, then process Solana tx in background
    res.status(202).json({ policyId, loanId: body.loan_id });

    // Background: execute loan-linked purchase on Solana
    (async () => {
      try {
        const farmerPubkey = new PublicKey(farmer.kast_wallet_address);
        const { data: session } = await serviceClient
          .from("verification_sessions")
          .select("ipfs_hash")
          .eq("id", loan.verification_session_id)
          .single();

        if (!session?.ipfs_hash) {
          throw new Error("Verification session missing IPFS hash");
        }

        const premiumBaseUnits = usdcToBaseUnits(body.premium_amount_usdc);
        const payoutBaseUnits = usdcToBaseUnits(body.payout_amount_usdc);
        const netLoanBaseUnits = usdcToBaseUnits(loan.amount_usdc - body.premium_amount_usdc);

        const coverageTypeNum = body.coverage_type === "drought" ? 0 : body.coverage_type === "flood" ? 1 : 2;

        const { policyTxSignature } = await executeLoanLinkedPurchase(
          farmerPubkey,
          policyId,
          premiumBaseUnits,
          payoutBaseUnits,
          netLoanBaseUnits,
          session.ipfs_hash,
          coverageTypeNum,
          body.coverage_type === "flood" ? 0 : 20,
          body.coverage_type === "drought" ? 0 : 200,
          body.coverage_days,
        );

        // Activate the policy
        await activatePolicy(policyId, policyTxSignature, serviceClient as AnySupabaseClient);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        insuranceLogger.error({
          operation: "purchase_loan_linked_solana",
          policyId,
          farmerId: farmer.id,
          error: errorMessage,
        });

        if (err instanceof PartialTransactionError) {
          await handleLoanLinkedFailure(policyId, "split_partial", errorMessage, undefined, serviceClient as AnySupabaseClient);
        } else {
          await handleLoanLinkedFailure(policyId, "atomic", errorMessage, undefined, serviceClient as AnySupabaseClient);
        }
      }
    })();
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);

    if (errorMessage.includes("already exists")) {
      res.status(409).json({ error: errorMessage });
      return;
    }

    insuranceLogger.error({
      operation: "purchase_loan_linked",
      farmerId: farmer.id,
      error: errorMessage,
    });
    res.status(422).json({ error: errorMessage });
  }
});

// ─── POST /api/insurance/purchase/standalone ─────────────────────────────────

router.post("/insurance/purchase/standalone", mutationLimiter, requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = purchaseStandaloneInsuranceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const body = parsed.data;
  const serviceClient = createServiceRoleClient();

  // Verify farmer
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id, kast_wallet_address, land_plots")
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(403).json({ error: "Farmer not found or does not belong to authenticated user" });
    return;
  }

  const landPlots = farmer.land_plots as Array<{ center_lat: number; center_lng: number; crop_type: string }>;
  if (!landPlots || body.land_plot_index >= landPlots.length) {
    res.status(422).json({ error: "Invalid land_plot_index" });
    return;
  }

  const plot = landPlots[body.land_plot_index];

  try {
    const { policyId } = await createStandalonePolicy(
      {
        farmer_id: farmer.id,
        land_plot_index: body.land_plot_index,
        coverage_type: body.coverage_type,
        coverage_days: body.coverage_days,
        payout_amount_usdc: body.payout_amount_usdc,
        premium_amount_usdc: body.premium_amount_usdc,
        lat: plot.center_lat,
        lng: plot.center_lng,
        idempotency_key: body.idempotency_key,
      },
      serviceClient as AnySupabaseClient,
    );

    insuranceLogger.info({
      operation: "purchase_standalone",
      policyId,
      farmerId: farmer.id,
      type: "standalone",
    });

    // Build unsigned transaction for client signing
    const farmerPubkey = new PublicKey(farmer.kast_wallet_address);
    const premiumBaseUnits = usdcToBaseUnits(body.premium_amount_usdc);
    const payoutBaseUnits = usdcToBaseUnits(body.payout_amount_usdc);
    const coverageTypeNum = body.coverage_type === "drought" ? 0 : body.coverage_type === "flood" ? 1 : 2;

    const transaction = await buildStandalonePurchaseTransaction(
      farmerPubkey,
      policyId,
      premiumBaseUnits,
      payoutBaseUnits,
      coverageTypeNum,
      body.coverage_type === "flood" ? 0 : 20,
      body.coverage_type === "drought" ? 0 : 200,
      body.coverage_days,
    );

    // Serialize the transaction for the client
    const serializedTx = transaction
      .serialize({ requireAllSignatures: false })
      .toString("base64");

    res.status(200).json({ policyId, unsignedTransaction: serializedTx });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    insuranceLogger.error({
      operation: "purchase_standalone",
      farmerId: farmer.id,
      error: errorMessage,
    });
    res.status(422).json({ error: errorMessage });
  }
});

// ─── POST /api/insurance/activate ────────────────────────────────────────────

router.post("/insurance/activate", mutationLimiter, requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = activateInsuranceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { policy_id, solana_tx_signature } = parsed.data;
  const serviceClient = createServiceRoleClient();

  // Verify farmer
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id")
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(403).json({ error: "Farmer not found" });
    return;
  }

  // Verify policy belongs to farmer and is pending
  const { data: policy, error: policyError } = await serviceClient
    .from("insurance_policies")
    .select("id, farmer_id, status")
    .eq("id", policy_id)
    .single();

  if (policyError || !policy) {
    res.status(404).json({ error: "Policy not found" });
    return;
  }

  if (policy.farmer_id !== farmer.id) {
    res.status(403).json({ error: "Policy does not belong to authenticated farmer" });
    return;
  }

  if (policy.status !== "pending") {
    // Handle duplicate activation gracefully
    if (policy.status === "active") {
      res.status(200).json({ status: "active", message: "Policy already activated" });
      return;
    }
    res.status(422).json({ error: `Cannot activate policy with status '${policy.status}'` });
    return;
  }

  try {
    const activated = await activatePolicy(policy_id, solana_tx_signature, serviceClient as AnySupabaseClient);

    insuranceLogger.info({
      operation: "activate_policy",
      policyId: policy_id,
      farmerId: farmer.id,
    });

    res.status(200).json({
      status: activated.status,
      activated_at: activated.activated_at,
      expires_at: activated.expires_at,
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    insuranceLogger.error({
      operation: "activate_policy",
      policyId: policy_id,
      farmerId: farmer.id,
      error: errorMessage,
    });
    res.status(422).json({ error: errorMessage });
  }
});

// ─── GET /api/insurance/policies ─────────────────────────────────────────────

router.get("/insurance/policies", generalLimiter, requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;
  const serviceClient = createServiceRoleClient();

  // Verify farmer
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id")
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  // Parse pagination params
  const limitParam = parseInt(req.query.limit as string, 10);
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 20;
  const cursor = req.query.cursor as string | undefined;

  try {
    let query = serviceClient
      .from("insurance_policies")
      .select("*")
      .eq("farmer_id", farmer.id)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (cursor) {
      query = query.lt("created_at", cursor);
    }

    const { data: policies, error } = await query;

    if (error) {
      throw new Error(error.message);
    }

    res.status(200).json({ policies: policies ?? [] });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: errorMessage });
  }
});

// ─── GET /api/insurance/policies/:policyId ───────────────────────────────────

router.get("/insurance/policies/:policyId", generalLimiter, requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;
  const { policyId } = req.params;
  const serviceClient = createServiceRoleClient();

  // Verify farmer
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id")
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(403).json({ error: "Farmer not found" });
    return;
  }

  try {
    const result = await getPolicyDetail(policyId as string, farmer.id, serviceClient as AnySupabaseClient);
    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    if (errorMessage.includes("not found")) {
      res.status(404).json({ error: errorMessage });
    } else {
      res.status(500).json({ error: errorMessage });
    }
  }
});

// ─── GET /api/insurance/weather/:policyId ────────────────────────────────────

router.get("/insurance/weather/:policyId", generalLimiter, requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;
  const { policyId } = req.params;
  const serviceClient = createServiceRoleClient();

  // Verify farmer
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id")
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(403).json({ error: "Farmer not found" });
    return;
  }

  try {
    const snapshots = await getWeatherForPolicy(policyId as string, farmer.id, serviceClient as AnySupabaseClient);
    res.status(200).json({ snapshots });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    if (errorMessage.includes("not found")) {
      res.status(404).json({ error: errorMessage });
    } else {
      res.status(500).json({ error: errorMessage });
    }
  }
});

// ─── POST /api/insurance/cancel/:policyId ────────────────────────────────────

router.post("/insurance/cancel/:policyId", mutationLimiter, requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;
  const { policyId } = req.params;
  const serviceClient = createServiceRoleClient();

  // Verify farmer
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id")
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(403).json({ error: "Farmer not found" });
    return;
  }

  try {
    await cancelPolicy(policyId as string, farmer.id, serviceClient as AnySupabaseClient);

    insuranceLogger.info({
      operation: "cancel_policy",
      policyId: policyId as string,
      farmerId: farmer.id,
    });

    res.status(200).json({ status: "cancelled" });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);

    if (errorMessage.includes("not found")) {
      res.status(404).json({ error: errorMessage });
    } else if (errorMessage.includes("Cannot cancel")) {
      res.status(422).json({ error: errorMessage });
    } else {
      res.status(500).json({ error: errorMessage });
    }
  }
});

// ─── POST /api/insurance/evaluate-triggers (cron) ────────────────────────────

router.post("/insurance/evaluate-triggers", requireCronSecret, async (_req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const serviceClient = createServiceRoleClient();

  try {
    // Reconcile chain state first to fix DB ↔ chain inconsistencies
    const reconciled = await reconcileChainState(serviceClient as AnySupabaseClient);

    // Then evaluate new triggers
    const result = await evaluateTriggers(serviceClient as AnySupabaseClient);

    res.status(200).json({
      ...result,
      reconciled,
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    insuranceLogger.error({
      operation: "evaluate_triggers",
      error: errorMessage,
    });
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/insurance/expire-policies (cron) ─────────────────────────────

router.post("/insurance/expire-policies", requireCronSecret, async (_req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const serviceClient = createServiceRoleClient();

  try {
    const result = await expirePolicies(serviceClient as AnySupabaseClient);
    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    insuranceLogger.error({
      operation: "expire_policies",
      error: errorMessage,
    });
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/insurance/retry-failed-payouts (cron) ─────────────────────────

router.post("/insurance/retry-failed-payouts", requireCronSecret, async (_req, res) => {
  try {
    validateEnv();
  } catch {
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const serviceClient = createServiceRoleClient();

  try {
    const result = await retryFailedPayouts(serviceClient as AnySupabaseClient);
    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    insuranceLogger.error({
      operation: "retry_failed_payouts",
      error: errorMessage,
    });
    res.status(500).json({ error: errorMessage });
  }
});

export default router;
