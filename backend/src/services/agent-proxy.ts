/**
 * Agent Proxy Service — validates agent-farmer mappings and delegates operations
 * to the database on behalf of farmers. The agent's identity appears only in
 * audit logs and commission records; the farmer's identity is used for all
 * downstream resource creation.
 *
 * Requirements: 4.2, 4.3, 4.5, 5.1, 5.2, 5.3, 5.4, 5.6, 6.1, 6.2, 6.3, 6.5,
 *              7.2, 7.3, 8.2, 8.3, 9.2, 9.3, 10.2, 10.3, 11.1, 11.2, 11.3, 11.6
 */

import crypto from "crypto";
import { createServiceRoleClient } from "../lib/supabase.js";
import { disburseLoan } from "./solana.js";
import * as auditLogService from "./audit-log.js";
import * as commissionService from "./commission.js";
import { usdcToBaseUnits, DEFAULT_LOAN_REPAYMENT_DAYS } from "@kisanset/shared/constants.js";

/** Verification session expiry — 10 minutes (matches shared/constants) */
const SESSION_EXPIRY_MS = 10 * 60 * 1000;

// ─── Types ──────────────────────────────────────────────────────────────────

export interface AgentFarmerMapping {
  id: string;
  agent_id: string;
  farmer_id: string;
  consent_given: boolean;
  consent_timestamp: string | null;
  status: "active" | "inactive";
  created_at: string;
  updated_at: string;
}

export interface FarmerOnboardData {
  full_name: string;
  phone_number: string;
  cnic_number?: string;
  land_plots: Array<{
    id: string;
    center_lat: number;
    center_lng: number;
    radius_m: number;
    crop_type: string;
  }>;
}

export interface FarmerFilters {
  search?: string;
  profile_complete?: boolean;
  page?: number;
  page_size?: number;
}

export interface FarmerWithStats {
  id: string;
  gmail_id: string;
  full_name: string | null;
  phone_number: string | null;
  cnic_number: string | null;
  land_plots: unknown;
  kast_wallet_address: string | null;
  profile_complete: boolean;
  created_at: string;
  verification_count: number;
}

export interface ProxyLoanData {
  verificationSessionId: string;
  amountUsdc: number;
}

export interface ProxyInsuranceData {
  loanId?: string;
  landPlotIndex: number;
  coverageType: "drought" | "flood" | "both";
  coverageDays: number;
  payoutAmountUsdc: number;
  premiumAmountUsdc: number;
  idempotencyKey: string;
}

export interface ProxyHarvestData {
  landPlotIndex: number;
  expectedYieldKg: number;
  estimatedPricePerKgUsdc: number;
  tokenizationPercentage: number;
  totalTokenSupply: number;
  expectedHarvestDate: string;
  platformFeeBps?: number;
}

export interface ProxySettlementData {
  offeringId: string;
  actualYieldSoldKg: number;
  actualPricePerKgUsdc: number;
  proofOfSale?: string;
}

// ─── Mapping Validation ─────────────────────────────────────────────────────

/**
 * Validates that an active mapping exists between the agent and farmer.
 * Throws an error with statusCode 403 if no active mapping is found.
 */
export async function validateMapping(
  agentId: string,
  farmerId: string,
): Promise<AgentFarmerMapping> {
  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("agent_farmer_mappings")
    .select("*")
    .eq("agent_id", agentId)
    .eq("farmer_id", farmerId)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to validate mapping: ${error.message}`);
  }

  if (!data) {
    const err = new Error("No active mapping exists between this agent and farmer");
    (err as any).statusCode = 403;
    throw err;
  }

  return data as AgentFarmerMapping;
}

/**
 * Checks that the agent has not exceeded the maximum active mapping limit (50).
 * Throws an error with statusCode 409 if the limit is reached.
 */
export async function checkMappingLimit(agentId: string): Promise<void> {
  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { count, error } = await (supabase as any)
    .from("agent_farmer_mappings")
    .select("id", { count: "exact", head: true })
    .eq("agent_id", agentId)
    .eq("status", "active");

  if (error) {
    throw new Error(`Failed to check mapping limit: ${error.message}`);
  }

  if ((count ?? 0) >= 50) {
    const err = new Error("Maximum active farmer mappings limit (50) reached");
    (err as any).statusCode = 409;
    throw err;
  }
}

// ─── Farmer Onboarding ──────────────────────────────────────────────────────

/**
 * Onboards a new farmer on behalf of the agent.
 * Creates a farmer record with a placeholder gmail_id, creates an active mapping
 * with consent_given=true, and logs the audit entry.
 * Handles duplicate phone number (409).
 */
export async function onboardFarmer(
  agentId: string,
  data: FarmerOnboardData,
): Promise<{ farmer: any; mapping: AgentFarmerMapping }> {
  const supabase = createServiceRoleClient();

  // Check mapping limit first
  await checkMappingLimit(agentId);

  // Generate placeholder gmail_id for agent-onboarded farmer
  const placeholderGmailId = `agent-onboarded-${crypto.randomUUID()}@kisanset.local`;

  // Create farmer record
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: farmer, error: farmerError } = await (supabase as any)
    .from("farmers")
    .insert({
      gmail_id: placeholderGmailId,
      full_name: data.full_name,
      phone_number: data.phone_number,
      cnic_number: data.cnic_number ?? null,
      land_plots: data.land_plots,
      onboarded_by_agent_id: agentId,
    })
    .select("*")
    .single();

  if (farmerError) {
    // Handle duplicate phone number (Postgres error code 23505)
    if (farmerError.code === "23505" && farmerError.message?.includes("phone_number")) {
      const err = new Error("A farmer with this phone number is already registered");
      (err as any).statusCode = 409;
      throw err;
    }
    throw new Error(`Failed to create farmer: ${farmerError.message}`);
  }

  // Create active mapping with consent
  const now = new Date().toISOString();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: mapping, error: mappingError } = await (supabase as any)
    .from("agent_farmer_mappings")
    .insert({
      agent_id: agentId,
      farmer_id: farmer.id,
      consent_given: true,
      consent_timestamp: now,
      status: "active",
    })
    .select("*")
    .single();

  if (mappingError) {
    throw new Error(`Failed to create mapping: ${mappingError.message}`);
  }

  // Log audit entry (non-critical)
  await auditLogService.log({
    agentId,
    farmerId: farmer.id,
    actionType: "farmer_onboarding",
    referenceId: farmer.id,
    details: { full_name: data.full_name, phone_number: data.phone_number },
  });

  return { farmer, mapping: mapping as AgentFarmerMapping };
}

// ─── Farmer List ────────────────────────────────────────────────────────────

/**
 * Gets all farmers mapped to an agent with search, profile_complete filtering,
 * and pagination. Includes verification_count from verification_sessions.
 */
export async function getAgentFarmers(
  agentId: string,
  filters?: FarmerFilters,
): Promise<FarmerWithStats[]> {
  const supabase = createServiceRoleClient();

  const page = filters?.page ?? 1;
  const pageSize = filters?.page_size ?? 20;
  const offset = (page - 1) * pageSize;

  // Get active farmer IDs for this agent
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: mappings, error: mappingError } = await (supabase as any)
    .from("agent_farmer_mappings")
    .select("farmer_id")
    .eq("agent_id", agentId)
    .eq("status", "active");

  if (mappingError) {
    throw new Error(`Failed to fetch mappings: ${mappingError.message}`);
  }

  if (!mappings || mappings.length === 0) {
    return [];
  }

  const farmerIds = mappings.map((m: { farmer_id: string }) => m.farmer_id);

  // Build farmer query
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (supabase as any)
    .from("farmers")
    .select("id, gmail_id, full_name, phone_number, cnic_number, land_plots, kast_wallet_address, profile_complete, created_at")
    .in("id", farmerIds)
    .order("created_at", { ascending: false });

  // Apply search filter (ILIKE on full_name or phone_number)
  if (filters?.search) {
    const searchTerm = `%${filters.search}%`;
    query = query.or(`full_name.ilike.${searchTerm},phone_number.ilike.${searchTerm}`);
  }

  // Apply profile_complete filter
  if (filters?.profile_complete !== undefined) {
    query = query.eq("profile_complete", filters.profile_complete);
  }

  // Apply pagination
  query = query.range(offset, offset + pageSize - 1);

  const { data: farmers, error: farmerError } = await query;

  if (farmerError) {
    throw new Error(`Failed to fetch farmers: ${farmerError.message}`);
  }

  if (!farmers || farmers.length === 0) {
    return [];
  }

  // Get verification counts for these farmers
  const resultFarmerIds = farmers.map((f: { id: string }) => f.id);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: verifications, error: verError } = await (supabase as any)
    .from("verification_sessions")
    .select("farmer_id")
    .in("farmer_id", resultFarmerIds)
    .eq("status", "completed");

  const verificationCounts: Record<string, number> = {};
  if (!verError && verifications) {
    for (const v of verifications) {
      verificationCounts[v.farmer_id] = (verificationCounts[v.farmer_id] ?? 0) + 1;
    }
  }

  return farmers.map((f: any) => ({
    ...f,
    profile_complete: f.profile_complete ?? false,
    verification_count: verificationCounts[f.id] ?? 0,
  })) as FarmerWithStats[];
}

// ─── Proxy Operations ───────────────────────────────────────────────────────

/**
 * Proxy verification: validates mapping, creates a verification session for the farmer
 * and immediately marks it as "complete" (agent-assisted in-person verification).
 * Logs audit and creates commission. Returns the session.
 */
export async function proxyVerification(
  agentId: string,
  farmerId: string,
): Promise<any> {
  await validateMapping(agentId, farmerId);

  const supabase = createServiceRoleClient();

  // Fetch the farmer's gmail_id to use as desktop_gmail (required NOT NULL column)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: farmer, error: farmerError } = await (supabase as any)
    .from("farmers")
    .select("id, gmail_id")
    .eq("id", farmerId)
    .single();

  if (farmerError || !farmer) {
    throw new Error("Farmer not found");
  }

  const sessionToken = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_EXPIRY_MS).toISOString();
  const now = new Date().toISOString();

  // Create verification session and mark it complete immediately.
  // Agent-assisted verification is in-person — the agent physically verifies
  // the farmer's identity, so the multi-step mobile/AI/geo pipeline is skipped.
  // A placeholder ipfs_hash is generated so the Solana contract can derive the
  // LoanAccount PDA when disbursing loans against this session.
  const placeholderIpfsHash = `agent-verified-${crypto.randomUUID()}`;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: session, error } = await (supabase as any)
    .from("verification_sessions")
    .insert({
      farmer_id: farmerId,
      session_token: sessionToken,
      desktop_gmail: farmer.gmail_id,
      status: "complete",
      expires_at: expiresAt,
      ipfs_hash: placeholderIpfsHash,
      ai_result: { agent_verified: true, agent_id: agentId, verified_at: now },
      geo_result: { agent_verified: true },
      liveness_result: { agent_verified: true },
    })
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to create verification session: ${error.message}`);
  }

  // Log audit (non-critical)
  await auditLogService.log({
    agentId,
    farmerId,
    actionType: "verification",
    referenceId: session.id,
    details: { method: "agent_in_person", session_id: session.id },
  });

  // Create commission (non-critical)
  await commissionService.create({
    agentId,
    farmerId,
    operationType: "verification",
    referenceId: session.id,
  });

  return session;
}

/**
 * Proxy loan request: validates mapping, verifies the farmer has a wallet and
 * a completed verification session, creates a pending loan, then triggers
 * Solana disbursement in the background (same pipeline as farmer-direct flow).
 *
 * Returns { loanId } immediately (caller should respond with 202).
 * The background task updates the loan to "disbursed" or "tx_failed".
 */
export async function proxyLoanRequest(
  agentId: string,
  farmerId: string,
  data: ProxyLoanData,
): Promise<{ loanId: string }> {
  await validateMapping(agentId, farmerId);

  const supabase = createServiceRoleClient();

  // Fetch farmer — must have a Phantom wallet connected
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: farmer, error: farmerError } = await (supabase as any)
    .from("farmers")
    .select("id, kast_wallet_address")
    .eq("id", farmerId)
    .single();

  if (farmerError || !farmer) {
    throw new Error("Farmer not found");
  }

  if (!farmer.kast_wallet_address) {
    const err = new Error("Farmer does not have a Phantom wallet connected. Please connect a wallet first.");
    (err as any).statusCode = 422;
    throw err;
  }

  // Validate verification session is complete with ipfs_hash
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: session, error: sessionError } = await (supabase as any)
    .from("verification_sessions")
    .select("id, farmer_id, status, ipfs_hash")
    .eq("id", data.verificationSessionId)
    .single();

  if (sessionError || !session) {
    const err = new Error("Verification session not found");
    (err as any).statusCode = 404;
    throw err;
  }

  if (session.status !== "complete") {
    const err = new Error("Verification session is not complete");
    (err as any).statusCode = 422;
    throw err;
  }

  if (session.farmer_id !== farmerId) {
    const err = new Error("Verification session does not belong to this farmer");
    (err as any).statusCode = 403;
    throw err;
  }

  if (!session.ipfs_hash) {
    const err = new Error("Verification session is missing IPFS hash — cannot derive loan PDA");
    (err as any).statusCode = 422;
    throw err;
  }

  // Check no existing pending/disbursed loan for this session
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: existingLoan } = await (supabase as any)
    .from("loans")
    .select("id, status")
    .eq("verification_session_id", data.verificationSessionId)
    .in("status", ["pending", "disbursed"])
    .maybeSingle();

  if (existingLoan) {
    const err = new Error("A loan already exists for this verification session");
    (err as any).statusCode = 409;
    throw err;
  }

  // Create pending loan record
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: loan, error: insertError } = await (supabase as any)
    .from("loans")
    .insert({
      farmer_id: farmerId,
      verification_session_id: data.verificationSessionId,
      amount_usdc: data.amountUsdc,
      status: "pending",
    })
    .select("id")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      const err = new Error("A loan already exists for this verification session");
      (err as any).statusCode = 409;
      throw err;
    }
    throw new Error(`Failed to create loan: ${insertError.message}`);
  }

  const loanId = loan.id;

  // Log audit (non-critical)
  await auditLogService.log({
    agentId,
    farmerId,
    actionType: "loan_disbursement",
    referenceId: loanId,
    details: { amount_usdc: data.amountUsdc, verification_session_id: data.verificationSessionId },
  });

  // Create commission (non-critical)
  await commissionService.create({
    agentId,
    farmerId,
    operationType: "loan_disbursement",
    referenceId: loanId,
  });

  // Background task: submit DisburseLoan instruction to Solana
  const amountBaseUnits = usdcToBaseUnits(data.amountUsdc);

  (async () => {
    try {
      const txSignature = await disburseLoan(
        farmer.kast_wallet_address,
        amountBaseUnits,
        session.ipfs_hash!,
      );

      const repaymentDays = parseInt(
        process.env.LOAN_REPAYMENT_DAYS ?? String(DEFAULT_LOAN_REPAYMENT_DAYS),
        10,
      );
      const disbursedAt = new Date();
      const dueDate = new Date(disbursedAt);
      dueDate.setDate(dueDate.getDate() + repaymentDays);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
        .from("loans")
        .update({
          status: "disbursed",
          solana_tx_signature: txSignature,
          disbursed_at: disbursedAt.toISOString(),
          due_date: dueDate.toISOString(),
        })
        .eq("id", loanId);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown Solana transaction error";
      console.error("[agent-proxy/loan] DisburseLoan failed:", errorMessage);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
        .from("loans")
        .update({
          status: "tx_failed",
          error_details: errorMessage,
        })
        .eq("id", loanId);
    }
  })();

  return { loanId };
}

/**
 * Proxy insurance purchase: validates mapping, creates an insurance policy for the farmer,
 * logs audit, and creates commission.
 */
export async function proxyInsurancePurchase(
  agentId: string,
  farmerId: string,
  data: ProxyInsuranceData,
): Promise<any> {
  await validateMapping(agentId, farmerId);

  const supabase = createServiceRoleClient();

  // Fetch farmer to get land plot GPS for weather region resolution
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: farmer, error: farmerError } = await (supabase as any)
    .from("farmers")
    .select("id, land_plots")
    .eq("id", farmerId)
    .single();

  if (farmerError || !farmer) {
    throw new Error("Farmer not found");
  }

  const landPlots = farmer.land_plots || [];
  const selectedPlot = landPlots[data.landPlotIndex];
  if (!selectedPlot) {
    throw new Error(`Land plot at index ${data.landPlotIndex} not found`);
  }

  // Create insurance policy for the farmer
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: policy, error } = await (supabase as any)
    .from("insurance_policies")
    .insert({
      farmer_id: farmerId,
      loan_id: data.loanId ?? null,
      land_plot_index: data.landPlotIndex,
      coverage_type: data.coverageType,
      coverage_days: data.coverageDays,
      payout_amount_usdc: data.payoutAmountUsdc,
      premium_amount_usdc: data.premiumAmountUsdc,
      status: "pending",
      idempotency_key: data.idempotencyKey,
    })
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to create insurance policy: ${error.message}`);
  }

  // Log audit (non-critical)
  await auditLogService.log({
    agentId,
    farmerId,
    actionType: "insurance_purchase",
    referenceId: policy.id,
  });

  // Create commission (non-critical)
  await commissionService.create({
    agentId,
    farmerId,
    operationType: "insurance_purchase",
    referenceId: policy.id,
  });

  return policy;
}

/**
 * Proxy harvest offering: validates mapping, creates a harvest offering for the farmer,
 * logs audit, and creates commission.
 */
export async function proxyHarvestOffering(
  agentId: string,
  farmerId: string,
  data: ProxyHarvestData,
): Promise<any> {
  await validateMapping(agentId, farmerId);

  const supabase = createServiceRoleClient();

  // Fetch farmer to get wallet and land plots
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: farmer, error: farmerError } = await (supabase as any)
    .from("farmers")
    .select("id, kast_wallet_address, land_plots")
    .eq("id", farmerId)
    .single();

  if (farmerError || !farmer) {
    throw new Error("Farmer not found");
  }

  const landPlots = farmer.land_plots || [];
  const selectedPlot = landPlots[data.landPlotIndex];
  const cropType = selectedPlot?.crop_type || "unknown";

  // Calculate token price
  const tokenPrice =
    (data.expectedYieldKg * data.estimatedPricePerKgUsdc * data.tokenizationPercentage) /
    (100 * data.totalTokenSupply);

  // Create harvest offering for the farmer
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: offering, error } = await (supabase as any)
    .from("harvest_offerings")
    .insert({
      farmer_id: farmerId,
      land_plot_index: data.landPlotIndex,
      expected_yield_kg: data.expectedYieldKg,
      estimated_price_per_kg_usdc: data.estimatedPricePerKgUsdc,
      tokenization_percentage: data.tokenizationPercentage,
      total_token_supply: data.totalTokenSupply,
      token_price_usdc: Math.round(tokenPrice * 10000) / 10000,
      crop_type: cropType,
      farmer_wallet_address: farmer.kast_wallet_address,
      expected_harvest_date: data.expectedHarvestDate,
      platform_fee_bps: data.platformFeeBps ?? 200,
      status: "draft",
    })
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to create harvest offering: ${error.message}`);
  }

  // Log audit (non-critical)
  await auditLogService.log({
    agentId,
    farmerId,
    actionType: "harvest_offering",
    referenceId: offering.id,
  });

  // Create commission (non-critical)
  await commissionService.create({
    agentId,
    farmerId,
    operationType: "harvest_offering",
    referenceId: offering.id,
  });

  return offering;
}

/**
 * Proxy settlement: validates mapping, creates a settlement for the farmer's offering,
 * logs audit, and creates commission.
 */
export async function proxySettlement(
  agentId: string,
  farmerId: string,
  data: ProxySettlementData,
): Promise<any> {
  await validateMapping(agentId, farmerId);

  const supabase = createServiceRoleClient();

  // Verify the offering belongs to the farmer
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: offering, error: offeringError } = await (supabase as any)
    .from("harvest_offerings")
    .select("id, farmer_id, tokenization_percentage, total_token_supply, tokens_sold")
    .eq("id", data.offeringId)
    .eq("farmer_id", farmerId)
    .single();

  if (offeringError || !offering) {
    throw new Error("Offering not found or does not belong to farmer");
  }

  // Create settlement record
  const totalRevenueUsdc =
    Math.round(data.actualYieldSoldKg * data.actualPricePerKgUsdc * 10000) / 10000;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: settlement, error } = await (supabase as any)
    .from("harvest_settlements")
    .insert({
      offering_id: data.offeringId,
      farmer_id: farmerId,
      actual_yield_sold_kg: data.actualYieldSoldKg,
      actual_price_per_kg_usdc: data.actualPricePerKgUsdc,
      total_revenue_usdc: totalRevenueUsdc,
      proof_of_sale: data.proofOfSale ?? null,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to create settlement: ${error.message}`);
  }

  // Log audit (non-critical)
  await auditLogService.log({
    agentId,
    farmerId,
    actionType: "settlement",
    referenceId: settlement.id,
  });

  // Create commission (non-critical)
  await commissionService.create({
    agentId,
    farmerId,
    operationType: "settlement",
    referenceId: settlement.id,
  });

  return settlement;
}

// ─── Mapping Management ─────────────────────────────────────────────────────

/**
 * Deactivates an agent-farmer mapping by setting status to 'inactive'.
 * Logs the mapping change in the audit log.
 */
export async function deactivateMapping(
  agentId: string,
  farmerId: string,
): Promise<void> {
  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("agent_farmer_mappings")
    .update({
      status: "inactive",
      updated_at: new Date().toISOString(),
    })
    .eq("agent_id", agentId)
    .eq("farmer_id", farmerId)
    .eq("status", "active")
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to deactivate mapping: ${error.message}`);
  }

  // Log audit (non-critical)
  await auditLogService.log({
    agentId,
    farmerId,
    actionType: "mapping_change",
    details: { action: "deactivated" },
  });
}

// ─── Wallet Management ──────────────────────────────────────────────────────

/**
 * Updates the farmer's wallet address (Phantom wallet).
 * Validates the agent-farmer mapping first.
 */
export async function updateFarmerWallet(
  agentId: string,
  farmerId: string,
  walletAddress: string,
): Promise<void> {
  await validateMapping(agentId, farmerId);

  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("farmers")
    .update({
      kast_wallet_address: walletAddress,
      updated_at: new Date().toISOString(),
    })
    .eq("id", farmerId);

  if (error) {
    throw new Error(`Failed to update wallet address: ${error.message}`);
  }

  // Log audit (non-critical)
  await auditLogService.log({
    agentId,
    farmerId,
    actionType: "wallet_update",
    details: { wallet_address: walletAddress },
  });
}

// ─── Verification Session Lookup ────────────────────────────────────────────

/**
 * Gets the latest completed verification session for a farmer.
 * Used by the loan panel to auto-populate the verification session ID.
 */
export async function getLatestVerificationSession(
  agentId: string,
  farmerId: string,
): Promise<any | null> {
  await validateMapping(agentId, farmerId);

  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("verification_sessions")
    .select("id, status, ipfs_hash, created_at")
    .eq("farmer_id", farmerId)
    .eq("status", "complete")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch verification sessions: ${error.message}`);
  }

  return data;
}

// ─── Loan Status ────────────────────────────────────────────────────────────

/**
 * Gets the status of a specific loan, validating the agent-farmer mapping.
 */
export async function getLoanStatus(
  agentId: string,
  farmerId: string,
  loanId: string,
): Promise<any> {
  await validateMapping(agentId, farmerId);

  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: loan, error } = await (supabase as any)
    .from("loans")
    .select("id, farmer_id, verification_session_id, amount_usdc, solana_tx_signature, status, created_at, disbursed_at, due_date, error_details")
    .eq("id", loanId)
    .eq("farmer_id", farmerId)
    .single();

  if (error || !loan) {
    const err = new Error("Loan not found");
    (err as any).statusCode = 404;
    throw err;
  }

  return {
    id: loan.id,
    status: loan.status,
    amountUsdc: loan.amount_usdc,
    txSignature: loan.solana_tx_signature,
    createdAt: loan.created_at,
    disbursedAt: loan.disbursed_at,
    dueDate: loan.due_date,
    errorDetails: loan.error_details,
  };
}
