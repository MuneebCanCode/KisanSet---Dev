/**
 * Insurance Engine — core policy lifecycle management service.
 * Handles policy creation, activation, cancellation, querying, and expiry.
 *
 * Requirements: 1.4, 1.5, 1.8, 2.4, 2.7, 5.5, 14.3, 14.4, 14.5, 14.6
 */

import {
  DEFAULT_DROUGHT_THRESHOLD_MM,
  DEFAULT_FLOOD_THRESHOLD_MM,
  LOAN_MIN_USDC,
  PAYOUT_RETRY_CONFIG,
} from "@kisanset/shared/constants.js";
import type {
  CoverageType,
  InsurancePolicy,
  WeatherSnapshot,
} from "@kisanset/shared/types.js";
import { resolveWeatherRegion } from "./weather-oracle.js";
import { getConnection } from "./solana.js";
import type { createClient } from "@supabase/supabase-js";

// ─── Types ──────────────────────────────────────────────────────────────────

type SupabaseClient = ReturnType<typeof createClient>;

export interface CreateLoanLinkedPolicyParams {
  farmer_id: string;
  loan_id: string;
  land_plot_index: number;
  coverage_type: CoverageType;
  coverage_days: number;
  payout_amount_usdc: number;
  premium_amount_usdc: number;
  lat: number;
  lng: number;
  idempotency_key?: string;
}

export interface CreateStandalonePolicyParams {
  farmer_id: string;
  land_plot_index: number;
  coverage_type: CoverageType;
  coverage_days: number;
  payout_amount_usdc: number;
  premium_amount_usdc: number;
  lat: number;
  lng: number;
  idempotency_key: string;
}

// ─── Policy Creation ────────────────────────────────────────────────────────

/**
 * Creates a loan-linked insurance policy with status 'pending'.
 * Resolves weather_region_id from GPS, sets default thresholds.
 *
 * Accepts an optional idempotency_key. If a policy with the same key
 * already exists, returns the existing policy instead of creating a new one.
 *
 * Validates:
 * - Net loan amount (gross - premium) >= 10 USDC
 * - No duplicate insurance on the same loan (status IN ('pending', 'active'))
 */
export async function createLoanLinkedPolicy(
  params: CreateLoanLinkedPolicyParams,
  supabase: SupabaseClient,
): Promise<{ policyId: string }> {
  // Check idempotency — return existing policy if key matches
  if (params.idempotency_key) {
    const existing = await findPolicyByIdempotencyKey(params.idempotency_key, supabase);
    if (existing) {
      return { policyId: existing.id };
    }
  }

  // Validate net loan amount >= 10 USDC
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- no generated DB types
  const { data: loan, error: loanError } = await (supabase as any)
    .from("loans")
    .select("id, amount_usdc, status")
    .eq("id", params.loan_id)
    .eq("farmer_id", params.farmer_id)
    .single();

  if (loanError || !loan) {
    throw new Error("Loan not found or does not belong to farmer");
  }

  const netAmount = loan.amount_usdc - params.premium_amount_usdc;
  if (netAmount < LOAN_MIN_USDC) {
    throw new Error(
      `Net loan amount after premium deduction (${netAmount} USDC) is below minimum ${LOAN_MIN_USDC} USDC`,
    );
  }

  // Validate no duplicate insurance on same loan
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: existingPolicies } = await (supabase as any)
    .from("insurance_policies")
    .select("id")
    .eq("loan_id", params.loan_id)
    .in("status", ["pending", "active"]);

  if (existingPolicies && existingPolicies.length > 0) {
    throw new Error("An active or pending insurance policy already exists for this loan");
  }

  // Resolve weather region from GPS
  const weather_region_id = resolveWeatherRegion(params.lat, params.lng);

  // Set default thresholds based on coverage type
  const thresholds = getDefaultThresholds(params.coverage_type);

  // Insert policy record
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: policy, error: insertError } = await (supabase as any)
    .from("insurance_policies")
    .insert({
      farmer_id: params.farmer_id,
      loan_id: params.loan_id,
      land_plot_index: params.land_plot_index,
      coverage_type: params.coverage_type,
      coverage_days: params.coverage_days,
      payout_amount_usdc: params.payout_amount_usdc,
      premium_amount_usdc: params.premium_amount_usdc,
      drought_threshold_mm: thresholds.drought_threshold_mm,
      flood_threshold_mm: thresholds.flood_threshold_mm,
      status: "pending",
      weather_region_id,
      idempotency_key: params.idempotency_key ?? null,
    })
    .select("id")
    .single();

  if (insertError) {
    throw new Error(`Failed to create loan-linked policy: ${insertError.message}`);
  }

  return { policyId: policy.id };
}

/**
 * Handles partial failure for loan-linked purchases.
 *
 * - Atomic tx failure: rollback DB policy to 'cancelled' with error_details.
 * - Split tx partial failure (second tx fails after first succeeds):
 *   retry up to 3 times with exponential backoff, then mark
 *   'partial_tx_failure_exhausted' for operator review.
 */
export async function handleLoanLinkedFailure(
  policyId: string,
  failureType: "atomic" | "split_partial",
  errorMessage: string,
  retryFn?: () => Promise<string>,
  supabase?: SupabaseClient,
): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase client is required");
  }

  if (failureType === "atomic") {
    // Atomic tx failed — rollback to cancelled
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any)
      .from("insurance_policies")
      .update({
        status: "cancelled",
        error_details: errorMessage,
        updated_at: new Date().toISOString(),
      })
      .eq("id", policyId);
    return;
  }

  // Split tx partial failure — retry the second tx up to 3 times
  if (failureType === "split_partial" && retryFn) {
    for (let attempt = 0; attempt < PAYOUT_RETRY_CONFIG.attempts; attempt++) {
      try {
        await retryFn();
        // Success — clear error state
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any)
          .from("insurance_policies")
          .update({
            error_details: null,
            retry_count: attempt + 1,
            updated_at: new Date().toISOString(),
          })
          .eq("id", policyId);
        return;
      } catch {
        const delayMs =
          PAYOUT_RETRY_CONFIG.baseDelayMs * PAYOUT_RETRY_CONFIG.multiplier ** attempt;
        await sleep(delayMs);
      }
    }

    // All retries exhausted — mark for operator review
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any)
      .from("insurance_policies")
      .update({
        status: "pending",
        error_details: "partial_tx_failure_exhausted",
        retry_count: PAYOUT_RETRY_CONFIG.attempts,
        updated_at: new Date().toISOString(),
      })
      .eq("id", policyId);
  }
}

/**
 * Creates a standalone insurance policy with status 'pending', no loan_id.
 * Accepts a client-generated idempotency_key (UUID v4).
 * If a policy with the same idempotency_key already exists, returns the existing policy.
 */
export async function createStandalonePolicy(
  params: CreateStandalonePolicyParams,
  supabase: SupabaseClient,
): Promise<{ policyId: string }> {
  // Check idempotency — return existing policy if key matches
  const existing = await findPolicyByIdempotencyKey(params.idempotency_key, supabase);
  if (existing) {
    return { policyId: existing.id };
  }

  // Resolve weather region from GPS
  const weather_region_id = resolveWeatherRegion(params.lat, params.lng);

  // Set default thresholds based on coverage type
  const thresholds = getDefaultThresholds(params.coverage_type);

  // Insert policy record (no loan_id for standalone)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: policy, error: insertError } = await (supabase as any)
    .from("insurance_policies")
    .insert({
      farmer_id: params.farmer_id,
      land_plot_index: params.land_plot_index,
      coverage_type: params.coverage_type,
      coverage_days: params.coverage_days,
      payout_amount_usdc: params.payout_amount_usdc,
      premium_amount_usdc: params.premium_amount_usdc,
      drought_threshold_mm: thresholds.drought_threshold_mm,
      flood_threshold_mm: thresholds.flood_threshold_mm,
      status: "pending",
      weather_region_id,
      idempotency_key: params.idempotency_key,
    })
    .select("id")
    .single();

  if (insertError) {
    throw new Error(`Failed to create standalone policy: ${insertError.message}`);
  }

  return { policyId: policy.id };
}

// ─── Policy Activation ──────────────────────────────────────────────────────

/**
 * Activates a pending policy after verifying the on-chain transaction.
 * Updates status to 'active', sets activated_at and expires_at.
 *
 * NOTE: On-chain verification is a placeholder that checks the transaction
 * exists via Solana RPC connection.getTransaction(). Full verification will
 * be wired when insurance-solana.ts is implemented.
 */
export async function activatePolicy(
  policyId: string,
  txSignature: string,
  supabase: SupabaseClient,
): Promise<InsurancePolicy> {
  // Verify transaction exists on-chain (placeholder)
  const connection = getConnection();
  const txInfo = await connection.getTransaction(txSignature, {
    maxSupportedTransactionVersion: 0,
  });

  if (!txInfo) {
    throw new Error("Transaction not found on-chain");
  }

  if (txInfo.meta?.err) {
    throw new Error("Transaction failed on-chain");
  }

  // Fetch the policy to get coverage_days
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: policy, error: fetchError } = await (supabase as any)
    .from("insurance_policies")
    .select("*")
    .eq("id", policyId)
    .single();

  if (fetchError || !policy) {
    throw new Error("Policy not found");
  }

  if (policy.status !== "pending") {
    throw new Error(`Cannot activate policy with status '${policy.status}'`);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + policy.coverage_days * 24 * 60 * 60 * 1000);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: updated, error: updateError } = await (supabase as any)
    .from("insurance_policies")
    .update({
      status: "active",
      payout_tx_signature: txSignature,
      activated_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      updated_at: now.toISOString(),
    })
    .eq("id", policyId)
    .select("*")
    .single();

  if (updateError) {
    throw new Error(`Failed to activate policy: ${updateError.message}`);
  }

  return updated as InsurancePolicy;
}

// ─── Policy Cancellation ────────────────────────────────────────────────────

/**
 * Cancels a pending policy.
 * Validates that the policy is in 'pending' status and belongs to the farmer.
 * For loan-linked policies, validates the loan has not been disbursed.
 */
export async function cancelPolicy(
  policyId: string,
  farmerId: string,
  supabase: SupabaseClient,
): Promise<void> {
  // Fetch the policy
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: policy, error: fetchError } = await (supabase as any)
    .from("insurance_policies")
    .select("*")
    .eq("id", policyId)
    .eq("farmer_id", farmerId)
    .single();

  if (fetchError || !policy) {
    throw new Error("Policy not found or does not belong to farmer");
  }

  if (policy.status !== "pending") {
    throw new Error(`Cannot cancel policy with status '${policy.status}'. Only 'pending' policies can be cancelled.`);
  }

  // For loan-linked policies, validate loan is not disbursed
  if (policy.loan_id) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: loan, error: loanError } = await (supabase as any)
      .from("loans")
      .select("id, status")
      .eq("id", policy.loan_id)
      .single();

    if (!loanError && loan && loan.status === "disbursed") {
      throw new Error("Cannot cancel insurance for a disbursed loan");
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: updateError } = await (supabase as any)
    .from("insurance_policies")
    .update({
      status: "cancelled",
      updated_at: new Date().toISOString(),
    })
    .eq("id", policyId);

  if (updateError) {
    throw new Error(`Failed to cancel policy: ${updateError.message}`);
  }
}

// ─── Policy Queries ─────────────────────────────────────────────────────────

/**
 * Returns all insurance policies for a farmer, ordered by created_at DESC.
 */
export async function getPoliciesForFarmer(
  farmerId: string,
  supabase: SupabaseClient,
): Promise<InsurancePolicy[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("insurance_policies")
    .select("*")
    .eq("farmer_id", farmerId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch policies: ${error.message}`);
  }

  return (data ?? []) as InsurancePolicy[];
}

/**
 * Returns a single policy with its associated weather snapshots.
 * Validates the policy belongs to the farmer.
 */
export async function getPolicyDetail(
  policyId: string,
  farmerId: string,
  supabase: SupabaseClient,
): Promise<{ policy: InsurancePolicy; weather_snapshots: WeatherSnapshot[] }> {
  // Fetch the policy
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: policy, error: policyError } = await (supabase as any)
    .from("insurance_policies")
    .select("*")
    .eq("id", policyId)
    .eq("farmer_id", farmerId)
    .single();

  if (policyError || !policy) {
    throw new Error("Policy not found or does not belong to farmer");
  }

  // Fetch weather snapshots for the policy's region and coverage period
  const snapshots = await getWeatherSnapshotsForPolicy(policy as InsurancePolicy, supabase);

  return {
    policy: policy as InsurancePolicy,
    weather_snapshots: snapshots,
  };
}

/**
 * Returns weather snapshots for a policy's region and coverage period.
 * Validates the policy belongs to the farmer.
 */
export async function getWeatherForPolicy(
  policyId: string,
  farmerId: string,
  supabase: SupabaseClient,
): Promise<WeatherSnapshot[]> {
  // Fetch the policy to get region and time window
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: policy, error: policyError } = await (supabase as any)
    .from("insurance_policies")
    .select("*")
    .eq("id", policyId)
    .eq("farmer_id", farmerId)
    .single();

  if (policyError || !policy) {
    throw new Error("Policy not found or does not belong to farmer");
  }

  return getWeatherSnapshotsForPolicy(policy as InsurancePolicy, supabase);
}

// ─── Policy Expiry ──────────────────────────────────────────────────────────

/**
 * Transitions expired policies:
 * - active → expired (where expires_at < NOW())
 * - pending → cancelled (where expires_at < NOW())
 *
 * Returns counts of transitioned policies.
 */
export async function expirePolicies(
  supabase: SupabaseClient,
): Promise<{ expired: number; cancelled: number }> {
  const now = new Date().toISOString();

  // Expire active policies
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: expiredData, error: expireError } = await (supabase as any)
    .from("insurance_policies")
    .update({
      status: "expired",
      updated_at: now,
    })
    .eq("status", "active")
    .lt("expires_at", now)
    .select("id");

  if (expireError) {
    console.error("[insurance] Failed to expire active policies:", expireError.message);
  }

  const expired = expiredData?.length ?? 0;

  // Cancel pending policies past expiry
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: cancelledData, error: cancelError } = await (supabase as any)
    .from("insurance_policies")
    .update({
      status: "cancelled",
      updated_at: now,
    })
    .eq("status", "pending")
    .lt("expires_at", now)
    .select("id");

  if (cancelError) {
    console.error("[insurance] Failed to cancel expired pending policies:", cancelError.message);
  }

  const cancelled = cancelledData?.length ?? 0;

  return { expired, cancelled };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Returns default drought/flood thresholds based on coverage type.
 */
function getDefaultThresholds(coverageType: CoverageType): {
  drought_threshold_mm: number | null;
  flood_threshold_mm: number | null;
} {
  switch (coverageType) {
    case "drought":
      return {
        drought_threshold_mm: DEFAULT_DROUGHT_THRESHOLD_MM,
        flood_threshold_mm: null,
      };
    case "flood":
      return {
        drought_threshold_mm: null,
        flood_threshold_mm: DEFAULT_FLOOD_THRESHOLD_MM,
      };
    case "both":
      return {
        drought_threshold_mm: DEFAULT_DROUGHT_THRESHOLD_MM,
        flood_threshold_mm: DEFAULT_FLOOD_THRESHOLD_MM,
      };
  }
}

/**
 * Finds a policy by idempotency_key. Returns null if not found.
 */
async function findPolicyByIdempotencyKey(
  idempotencyKey: string,
  supabase: SupabaseClient,
): Promise<{ id: string } | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("insurance_policies")
    .select("id")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as { id: string };
}

/**
 * Fetches weather snapshots for a policy's region and coverage period.
 * Uses activated_at as the start of the window (or created_at if not yet activated).
 */
async function getWeatherSnapshotsForPolicy(
  policy: InsurancePolicy,
  supabase: SupabaseClient,
): Promise<WeatherSnapshot[]> {
  if (!policy.weather_region_id) {
    return [];
  }

  // Determine the time window
  const startDate = policy.activated_at ?? policy.created_at;
  const endDate = policy.expires_at ?? new Date().toISOString();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("weather_snapshots")
    .select("*")
    .eq("region_id", policy.weather_region_id)
    .gte("observation_timestamp", startDate)
    .lte("observation_timestamp", endDate)
    .order("observation_timestamp", { ascending: false });

  if (error) {
    console.error(
      `[insurance] Failed to fetch weather snapshots for policy ${policy.id}:`,
      error.message,
    );
    return [];
  }

  return (data ?? []) as WeatherSnapshot[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
