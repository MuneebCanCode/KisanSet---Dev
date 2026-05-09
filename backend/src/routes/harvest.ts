/**
 * Harvest tokenization API endpoints.
 *
 * Requirements: 10.1–10.15, 15.2, 15.4, 16.1–16.4
 */

import { Router } from "express";
import { requireAuth } from "../services/auth.js";
import { requireAdminApiKey } from "../lib/admin-auth.js";
import { requireCronSecret } from "../lib/cron-auth.js";
import { generalLimiter, mutationLimiter } from "../lib/rate-limit.js";
import { harvestLogger } from "../lib/harvest-logger.js";
import { createServiceRoleClient } from "../lib/supabase.js";
import {
  createOfferingSchema,
  purchaseTokensSchema,
  confirmPurchaseSchema,
  settleOfferingSchema,
  confirmDepositSchema,
  retryDepositSchema,
  resolveSettlementSchema,
  listOfferingsQuerySchema,
} from "../lib/schemas.js";
import {
  createOffering,
  processPurchase,
  confirmPurchase,
  createSettlement,
  confirmDeposit,
  retryDeposit,
  resolveSettlement,
  processExpiredOfferings,
  cleanupExpiredPurchases,
  reconcileEscrowBalances,
  cancelOffering,
  closeOfferingForPurchases,
} from "../services/harvest.js";
import { getEscrowBalance } from "../services/harvest-solana.js";

const router = Router();

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase generic mismatch
type AnySupabaseClient = any;

// ─── Helpers ────────────────────────────────────────────────────────────────

function isSystemPaused(): boolean {
  return process.env.HARVEST_SYSTEM_PAUSED === "true";
}

/**
 * Derives the farmer row from the authenticated user's email.
 * Returns null if the farmer is not found.
 */
async function getFarmerFromUser(userEmail: string) {
  const serviceClient = createServiceRoleClient();
  const { data: farmer, error } = await (serviceClient as AnySupabaseClient)
    .from("farmers")
    .select("id, kast_wallet_address, land_plots")
    .eq("gmail_id", userEmail)
    .single();

  if (error || !farmer) return null;
  return farmer;
}

// ─── POST /api/harvest/create ────────────────────────────────────────────────

router.post("/harvest/create", requireAuth, mutationLimiter, async (req, res) => {
  if (isSystemPaused()) {
    res.status(503).json({ error: "Harvest tokenization system is temporarily paused for maintenance" });
    return;
  }

  const user = req.user!;

  const parsed = createOfferingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const farmer = await getFarmerFromUser(user.email!);
  if (!farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  try {
    const offering = await createOffering(farmer.id, parsed.data);

    harvestLogger.info({
      operation: "create_offering",
      offeringId: offering.id,
      farmerId: farmer.id,
    });

    res.status(201).json({ offering });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const statusCode = (err as any)?.statusCode || (err as any)?.code === "VERIFICATION_EXPIRED" ? 422 : 500;

    if (errorMessage.includes("already exists") || errorMessage.includes("limit")) {
      res.status(409).json({ error: errorMessage });
      return;
    }

    harvestLogger.error({ operation: "create_offering", farmerId: farmer.id, error: errorMessage });
    res.status(statusCode).json({ error: errorMessage });
  }
});

// ─── GET /api/harvest/offerings ──────────────────────────────────────────────

router.get("/harvest/offerings", requireAuth, generalLimiter, async (req, res) => {
  const parsed = listOfferingsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { status, crop_type, min_price, max_price, sort_by, sort_order, page, page_size } = parsed.data;
  const serviceClient = createServiceRoleClient();

  try {
    let query = (serviceClient as AnySupabaseClient)
      .from("harvest_offerings")
      .select("*", { count: "exact" });

    // Default marketplace filter: only show public statuses
    if (status) {
      query = query.eq("status", status);
    } else {
      query = query.in("status", ["open", "funded", "closed", "settling", "settled", "expired"]);
    }

    if (crop_type) query = query.eq("crop_type", crop_type);
    if (min_price !== undefined) query = query.gte("token_price_usdc", min_price);
    if (max_price !== undefined) query = query.lte("token_price_usdc", max_price);

    // Sorting
    const sortColumn = sort_by || "created_at";
    query = query.order(sortColumn, { ascending: sort_order === "asc" });

    // Pagination
    const offset = (page - 1) * page_size;
    query = query.range(offset, offset + page_size - 1);

    const { data: offerings, error, count } = await query;

    if (error) throw new Error(error.message);

    res.status(200).json({
      offerings: offerings ?? [],
      total: count ?? 0,
      page,
      page_size,
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: errorMessage });
  }
});

// ─── GET /api/harvest/offerings/:offeringId ──────────────────────────────────

router.get("/harvest/offerings/:offeringId", requireAuth, generalLimiter, async (req, res) => {
  const offeringId = req.params.offeringId as string;
  const serviceClient = createServiceRoleClient();

  try {
    // Fetch offering
    const { data: offering, error: offeringError } = await (serviceClient as AnySupabaseClient)
      .from("harvest_offerings")
      .select("*")
      .eq("id", offeringId)
      .single();

    if (offeringError || !offering) {
      res.status(404).json({ error: "Offering not found" });
      return;
    }

    // Purchase summary
    const { data: purchases } = await (serviceClient as AnySupabaseClient)
      .from("token_purchases")
      .select("id, token_quantity, total_cost_usdc, status")
      .eq("offering_id", offeringId)
      .eq("status", "confirmed");

    const purchase_summary = {
      total_purchases: purchases?.length ?? 0,
      total_tokens_sold: purchases?.reduce((sum: number, p: any) => sum + p.token_quantity, 0) ?? 0,
      total_invested_usdc: purchases?.reduce((sum: number, p: any) => sum + p.total_cost_usdc, 0) ?? 0,
    };

    // Escrow balance (on-chain)
    let escrow_balance: number | null = null;
    try {
      if (offering.escrow_pda_address) {
        escrow_balance = await getEscrowBalance(offeringId);
      }
    } catch {
      escrow_balance = null;
    }

    // Settlement (if exists)
    const { data: settlement } = await (serviceClient as AnySupabaseClient)
      .from("harvest_settlements")
      .select("*")
      .eq("offering_id", offeringId)
      .maybeSingle();

    res.status(200).json({
      offering,
      purchase_summary,
      escrow_balance,
      ...(settlement ? { settlement } : {}),
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: errorMessage });
  }
});

// ─── GET /api/harvest/my-offerings ────────────────────────────────────────────

router.get("/harvest/my-offerings", requireAuth, generalLimiter, async (req, res) => {
  const user = req.user!;
  const farmer = await getFarmerFromUser(user.email!);
  if (!farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  const serviceClient = createServiceRoleClient();

  try {
    const { data: offerings, error } = await (serviceClient as AnySupabaseClient)
      .from("harvest_offerings")
      .select("*")
      .eq("farmer_id", farmer.id)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);

    res.status(200).json({ offerings: offerings ?? [] });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: errorMessage });
  }
});

// ─── GET /api/harvest/my-investments ─────────────────────────────────────────

router.get("/harvest/my-investments", requireAuth, generalLimiter, async (req, res) => {
  const user = req.user!;
  const farmer = await getFarmerFromUser(user.email!);
  if (!farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  const serviceClient = createServiceRoleClient();

  try {
    const { data: purchases, error } = await (serviceClient as AnySupabaseClient)
      .from("token_purchases")
      .select("*, harvest_offerings(*)")
      .eq("investor_id", farmer.id)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);

    // Reshape: attach offering as nested object
    const investments = (purchases ?? []).map((p: any) => ({
      ...p,
      offering: p.harvest_offerings,
      harvest_offerings: undefined,
    }));

    res.status(200).json({ investments });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/purchase ──────────────────────────────────────────────

router.post("/harvest/purchase", requireAuth, mutationLimiter, async (req, res) => {
  if (isSystemPaused()) {
    res.status(503).json({ error: "Harvest tokenization system is temporarily paused for maintenance" });
    return;
  }

  const user = req.user!;

  const parsed = purchaseTokensSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const farmer = await getFarmerFromUser(user.email!);
  if (!farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  try {
    const result = await processPurchase(farmer.id, parsed.data);

    harvestLogger.info({
      operation: "purchase_tokens",
      offeringId: parsed.data.offering_id,
      investorId: farmer.id,
      purchaseId: result.purchase_id,
    });

    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const statusCode = (err as any)?.statusCode;

    if (statusCode === 409 || errorMessage.includes("already exists") || errorMessage.includes("OFFERING_SETTLED")) {
      res.status(409).json({ error: errorMessage });
      return;
    }
    if (statusCode === 429 || errorMessage.includes("pending purchase")) {
      res.status(429).json({ error: errorMessage });
      return;
    }
    if (statusCode === 422) {
      res.status(422).json({ error: errorMessage });
      return;
    }

    harvestLogger.error({ operation: "purchase_tokens", investorId: farmer.id, error: errorMessage });
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/purchase/confirm ──────────────────────────────────────

router.post("/harvest/purchase/confirm", requireAuth, mutationLimiter, async (req, res) => {
  const parsed = confirmPurchaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { purchase_id, tx_signature, idempotency_key } = parsed.data;

  try {
    const purchase = await confirmPurchase(purchase_id, tx_signature, idempotency_key);

    harvestLogger.info({
      operation: "confirm_purchase",
      purchaseId: purchase_id,
      txSignature: tx_signature,
    });

    res.status(200).json({ purchase });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const statusCode = (err as any)?.statusCode;

    if (errorMessage.includes("not found")) {
      res.status(404).json({ error: errorMessage });
      return;
    }
    if (statusCode === 409 || errorMessage.includes("already confirmed") || errorMessage.includes("OFFERING_SETTLED")) {
      res.status(409).json({ error: errorMessage });
      return;
    }
    if (errorMessage.includes("expired") || errorMessage.includes("failed")) {
      res.status(400).json({ error: errorMessage });
      return;
    }

    harvestLogger.error({ operation: "confirm_purchase", purchaseId: purchase_id, error: errorMessage });
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/settle ─────────────────────────────────────────────────

router.post("/harvest/settle", requireAuth, mutationLimiter, async (req, res) => {
  if (isSystemPaused()) {
    res.status(503).json({ error: "Harvest tokenization system is temporarily paused for maintenance" });
    return;
  }

  const user = req.user!;

  const parsed = settleOfferingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const farmer = await getFarmerFromUser(user.email!);
  if (!farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  try {
    const result = await createSettlement(farmer.id, parsed.data);

    harvestLogger.info({
      operation: "create_settlement",
      offeringId: parsed.data.offering_id,
      farmerId: farmer.id,
      requiresReview: result.requires_review,
    });

    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const statusCode = (err as any)?.statusCode;

    if (errorMessage.includes("not found") || errorMessage.includes("does not belong")) {
      res.status(403).json({ error: errorMessage });
      return;
    }
    if (statusCode === 409 || errorMessage.includes("already")) {
      res.status(409).json({ error: errorMessage });
      return;
    }

    harvestLogger.error({ operation: "create_settlement", farmerId: farmer.id, error: errorMessage });
    res.status(422).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/settle/confirm-deposit ────────────────────────────────

router.post("/harvest/settle/confirm-deposit", requireAuth, mutationLimiter, async (req, res) => {
  const parsed = confirmDepositSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { settlement_id, deposit_tx_signature } = parsed.data;

  try {
    const settlement = await confirmDeposit(settlement_id, deposit_tx_signature);

    harvestLogger.info({
      operation: "confirm_deposit",
      settlementId: settlement_id,
      txSignature: deposit_tx_signature,
    });

    res.status(200).json({ settlement });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);

    if (errorMessage.includes("not found")) {
      res.status(404).json({ error: errorMessage });
      return;
    }

    harvestLogger.error({ operation: "confirm_deposit", settlementId: settlement_id, error: errorMessage });
    res.status(400).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/settle/retry-deposit ──────────────────────────────────

router.post("/harvest/settle/retry-deposit", requireAuth, mutationLimiter, async (req, res) => {
  const parsed = retryDepositSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const user = req.user!;
  const farmer = await getFarmerFromUser(user.email!);
  if (!farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  try {
    const result = await retryDeposit(parsed.data.settlement_id, farmer.id);

    harvestLogger.info({
      operation: "retry_deposit",
      settlementId: parsed.data.settlement_id,
      farmerId: farmer.id,
    });

    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const statusCode = (err as any)?.statusCode;

    if (errorMessage.includes("not found")) {
      res.status(404).json({ error: errorMessage });
      return;
    }
    if (statusCode === 403 || errorMessage.includes("does not belong")) {
      res.status(403).json({ error: errorMessage });
      return;
    }
    if (statusCode === 409) {
      res.status(409).json({ error: errorMessage });
      return;
    }

    harvestLogger.error({ operation: "retry_deposit", settlementId: parsed.data.settlement_id, error: errorMessage });
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/settle/resolve (Operator) ────────────────────────────

router.post("/harvest/settle/resolve", requireAdminApiKey, mutationLimiter, async (req, res) => {
  const parsed = resolveSettlementSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { settlement_id, resolution, adjusted_revenue_usdc } = parsed.data;

  try {
    const result = await resolveSettlement(settlement_id, resolution, adjusted_revenue_usdc);

    harvestLogger.info({
      operation: "resolve_settlement",
      settlementId: settlement_id,
      resolution,
      distributionTriggered: result.distribution_triggered,
    });

    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const statusCode = (err as any)?.statusCode;

    if (errorMessage.includes("not found")) {
      res.status(404).json({ error: errorMessage });
      return;
    }
    if (statusCode === 409 || errorMessage.includes("already")) {
      res.status(409).json({ error: errorMessage });
      return;
    }

    harvestLogger.error({ operation: "resolve_settlement", settlementId: settlement_id, error: errorMessage });
    res.status(422).json({ error: errorMessage });
  }
});

// ─── GET /api/harvest/settlements/pending-review (Operator) ─────────────────

router.get("/harvest/settlements/pending-review", requireAdminApiKey, generalLimiter, async (_req, res) => {
  const serviceClient = createServiceRoleClient();

  try {
    const { data: settlements, error } = await (serviceClient as AnySupabaseClient)
      .from("harvest_settlements")
      .select("*, harvest_offerings(*)")
      .in("status", ["review_required", "pending_review"])
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);

    // Reshape: attach offering as nested object
    const result = (settlements ?? []).map((s: any) => ({
      ...s,
      offering: s.harvest_offerings,
      harvest_offerings: undefined,
    }));

    res.status(200).json({ settlements: result });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/expire-offerings (Cron) ──────────────────────────────

router.post("/harvest/expire-offerings", requireCronSecret, async (_req, res) => {
  try {
    const result = await processExpiredOfferings();

    harvestLogger.info({
      operation: "expire_offerings",
      expired: result.expired,
      refunded: result.refunded,
    });

    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    harvestLogger.error({ operation: "expire_offerings", error: errorMessage });
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/cleanup-expired-purchases (Cron) ─────────────────────

router.post("/harvest/cleanup-expired-purchases", requireCronSecret, async (_req, res) => {
  try {
    const result = await cleanupExpiredPurchases();

    harvestLogger.info({
      operation: "cleanup_expired_purchases",
      cleaned: result.cleaned,
    });

    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    harvestLogger.error({ operation: "cleanup_expired_purchases", error: errorMessage });
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/reconcile (Cron) ──────────────────────────────────────

router.post("/harvest/reconcile", requireCronSecret, async (_req, res) => {
  try {
    const result = await reconcileEscrowBalances();

    harvestLogger.info({
      operation: "reconcile_escrow",
      checked: result.checked,
      discrepancies: result.discrepancies,
    });

    res.status(200).json(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    harvestLogger.error({ operation: "reconcile_escrow", error: errorMessage });
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/offerings/:offeringId/cancel ─────────────────────────

router.post("/harvest/offerings/:offeringId/cancel", requireAuth, mutationLimiter, async (req, res) => {
  const user = req.user!;
  const offeringId = req.params.offeringId as string;

  const farmer = await getFarmerFromUser(user.email!);
  if (!farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  try {
    await cancelOffering(offeringId, farmer.id);

    harvestLogger.info({
      operation: "cancel_offering",
      offeringId,
      farmerId: farmer.id,
    });

    res.status(200).json({ status: "cancelled" });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const statusCode = (err as any)?.statusCode;

    if (errorMessage.includes("not found") || errorMessage.includes("does not belong")) {
      res.status(404).json({ error: errorMessage });
      return;
    }
    if (statusCode === 409 || errorMessage.includes("Cannot cancel")) {
      res.status(409).json({ error: errorMessage });
      return;
    }

    harvestLogger.error({ operation: "cancel_offering", offeringId, error: errorMessage });
    res.status(500).json({ error: errorMessage });
  }
});

// ─── POST /api/harvest/offerings/:offeringId/close ──────────────────────────

router.post("/harvest/offerings/:offeringId/close", requireAuth, mutationLimiter, async (req, res) => {
  const user = req.user!;
  const offeringId = req.params.offeringId as string;

  const farmer = await getFarmerFromUser(user.email!);
  if (!farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  try {
    await closeOfferingForPurchases(offeringId, farmer.id);

    harvestLogger.info({
      operation: "close_offering",
      offeringId,
      farmerId: farmer.id,
    });

    res.status(200).json({ status: "closed" });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const statusCode = (err as any)?.statusCode;

    if (errorMessage.includes("not found") || errorMessage.includes("does not belong")) {
      res.status(404).json({ error: errorMessage });
      return;
    }
    if (statusCode === 409 || errorMessage.includes("Cannot close")) {
      res.status(409).json({ error: errorMessage });
      return;
    }

    harvestLogger.error({ operation: "close_offering", offeringId, error: errorMessage });
    res.status(500).json({ error: errorMessage });
  }
});

export default router;
