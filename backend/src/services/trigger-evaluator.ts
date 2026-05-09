/**
 * Payout Trigger Evaluator — evaluates active insurance policies against
 * weather data and initiates payouts when trigger conditions are met.
 *
 * Handles drought evaluation (cumulative rainfall over coverage_days),
 * flood evaluation (cumulative rainfall over 48h rolling window),
 * failed payout retries, and chain state reconciliation.
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.6, 5.7
 */

import {
  WEATHER_FETCH_INTERVAL_HOURS,
  TRIGGER_EVALUATION_INTERVAL_HOURS,
  PAYOUT_RETRY_CONFIG,
} from "@kisanset/shared/constants.js";
import type { InsurancePolicy } from "@kisanset/shared/types.js";
import type { createClient } from "@supabase/supabase-js";

// ─── Types ──────────────────────────────────────────────────────────────────

type SupabaseClient = ReturnType<typeof createClient>;

export interface TriggerEvaluationResult {
  evaluated: number;
  triggered: number;
  errors: number;
  hasMore: boolean;
}

export interface RetryResult {
  retried: number;
  succeeded: number;
  permanentlyFailed: number;
}

export interface ReconcileResult {
  checked: number;
  fixed: number;
}

interface TriggerDetails {
  evaluation_timestamp: string;
  oracle_snapshot_ids: string[];
  cumulative_rainfall_mm: number;
  threshold_mm: number;
  coverage_type: string;
  observation_window_hours: number;
  data_sufficiency_percentage: number;
}

// ─── Trigger Evaluation ─────────────────────────────────────────────────────

/**
 * Evaluates active insurance policies against weather data in batches of 100.
 *
 * For each policy:
 * 1. Query weather_snapshots for the relevant region and time window
 * 2. Check data sufficiency (>= 50% expected snapshots)
 * 3. Evaluate drought/flood thresholds
 * 4. If triggered: atomically update status, check pool balance, initiate payout
 *
 * Returns hasMore=true if more than 100 active policies exist.
 */
export async function evaluateTriggers(
  supabase: SupabaseClient,
): Promise<TriggerEvaluationResult> {
  let evaluated = 0;
  let triggered = 0;
  let errors = 0;

  // Query up to 100 active policies ordered by expires_at ASC
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: policies, error: queryError } = await (supabase as any)
    .from("insurance_policies")
    .select("*")
    .eq("status", "active")
    .order("expires_at", { ascending: true })
    .limit(100);

  if (queryError) {
    console.error("[trigger-evaluator] Failed to query active policies:", queryError.message);
    return { evaluated: 0, triggered: 0, errors: 1, hasMore: false };
  }

  if (!policies || policies.length === 0) {
    return { evaluated: 0, triggered: 0, errors: 0, hasMore: false };
  }

  // Check if there are more policies beyond the batch
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { count } = await (supabase as any)
    .from("insurance_policies")
    .select("id", { count: "exact", head: true })
    .eq("status", "active");

  const hasMore = (count ?? 0) > 100;

  for (const policy of policies as InsurancePolicy[]) {
    try {
      const result = await evaluatePolicy(policy, supabase);
      evaluated++;
      if (result) {
        triggered++;
      }
    } catch (err) {
      errors++;
      console.error(
        `[trigger-evaluator] Error evaluating policy ${policy.id}:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  return { evaluated, triggered, errors, hasMore };
}

// ─── Single Policy Evaluation ───────────────────────────────────────────────

/**
 * Evaluates a single policy against weather data.
 * Returns true if the policy was triggered, false otherwise.
 */
async function evaluatePolicy(
  policy: InsurancePolicy,
  supabase: SupabaseClient,
): Promise<boolean> {
  if (!policy.weather_region_id) {
    console.warn(`[trigger-evaluator] Policy ${policy.id} has no weather_region_id, skipping`);
    return false;
  }

  // Skip policies with no valid weather snapshot in previous 6 hours
  const sixHoursAgo = new Date(
    Date.now() - TRIGGER_EVALUATION_INTERVAL_HOURS * 60 * 60 * 1000,
  ).toISOString();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: recentSnapshots } = await (supabase as any)
    .from("weather_snapshots")
    .select("id")
    .eq("region_id", policy.weather_region_id)
    .eq("metric_type", "rainfall")
    .eq("status", "valid")
    .gte("observation_timestamp", sixHoursAgo)
    .limit(1);

  if (!recentSnapshots || recentSnapshots.length === 0) {
    console.warn(
      `[trigger-evaluator] No valid weather snapshot in previous ${TRIGGER_EVALUATION_INTERVAL_HOURS}h for policy ${policy.id} (region: ${policy.weather_region_id}), skipping`,
    );
    return false;
  }

  // Evaluate based on coverage type
  const coverageType = policy.coverage_type;

  if (coverageType === "drought" || coverageType === "both") {
    const droughtResult = await evaluateDrought(policy, supabase);
    if (droughtResult) {
      return await triggerPolicy(policy, droughtResult, supabase);
    }
  }

  if (coverageType === "flood" || coverageType === "both") {
    const floodResult = await evaluateFlood(policy, supabase);
    if (floodResult) {
      return await triggerPolicy(policy, floodResult, supabase);
    }
  }

  return false;
}

// ─── Drought Evaluation ─────────────────────────────────────────────────────

/**
 * Evaluates drought trigger: sum rainfall over coverage_days.
 * Trigger if cumulative rainfall < drought_threshold_mm.
 * Requires >= 50% expected snapshots.
 */
async function evaluateDrought(
  policy: InsurancePolicy,
  supabase: SupabaseClient,
): Promise<TriggerDetails | null> {
  if (policy.drought_threshold_mm == null) {
    return null;
  }

  const coverageDays = policy.coverage_days;
  const windowStart = new Date(
    Date.now() - coverageDays * 24 * 60 * 60 * 1000,
  ).toISOString();

  // Query rainfall snapshots for the coverage window
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: snapshots, error } = await (supabase as any)
    .from("weather_snapshots")
    .select("id, value, observation_timestamp")
    .eq("region_id", policy.weather_region_id)
    .eq("metric_type", "rainfall")
    .eq("status", "valid")
    .gte("observation_timestamp", windowStart)
    .order("observation_timestamp", { ascending: true });

  if (error) {
    console.error(
      `[trigger-evaluator] Failed to query drought snapshots for policy ${policy.id}:`,
      error.message,
    );
    return null;
  }

  const snapshotCount = snapshots?.length ?? 0;
  const expectedSnapshots = Math.floor(
    (coverageDays * 24) / WEATHER_FETCH_INTERVAL_HOURS,
  );
  const sufficiencyPercentage =
    expectedSnapshots > 0 ? (snapshotCount / expectedSnapshots) * 100 : 0;

  // Skip if < 50% expected snapshots
  if (sufficiencyPercentage < 50) {
    console.warn(
      `[trigger-evaluator] Insufficient drought data for policy ${policy.id}: ${snapshotCount}/${expectedSnapshots} snapshots (${sufficiencyPercentage.toFixed(1)}%)`,
    );
    return null;
  }

  // Sum cumulative rainfall
  const cumulativeRainfall = (snapshots ?? []).reduce(
    (sum: number, s: { value: number }) => sum + s.value,
    0,
  );

  // Trigger if below threshold
  if (cumulativeRainfall < policy.drought_threshold_mm) {
    return {
      evaluation_timestamp: new Date().toISOString(),
      oracle_snapshot_ids: (snapshots ?? []).map((s: { id: string }) => s.id),
      cumulative_rainfall_mm: cumulativeRainfall,
      threshold_mm: policy.drought_threshold_mm,
      coverage_type: "drought",
      observation_window_hours: coverageDays * 24,
      data_sufficiency_percentage: Math.round(sufficiencyPercentage * 100) / 100,
    };
  }

  return null;
}

// ─── Flood Evaluation ───────────────────────────────────────────────────────

/**
 * Evaluates flood trigger: sum rainfall over 48h rolling window.
 * Trigger if cumulative rainfall > flood_threshold_mm.
 * Requires >= 50% expected snapshots.
 */
async function evaluateFlood(
  policy: InsurancePolicy,
  supabase: SupabaseClient,
): Promise<TriggerDetails | null> {
  if (policy.flood_threshold_mm == null) {
    return null;
  }

  const floodWindowHours = 48;
  const windowStart = new Date(
    Date.now() - floodWindowHours * 60 * 60 * 1000,
  ).toISOString();

  // Query rainfall snapshots for the 48h window
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: snapshots, error } = await (supabase as any)
    .from("weather_snapshots")
    .select("id, value, observation_timestamp")
    .eq("region_id", policy.weather_region_id)
    .eq("metric_type", "rainfall")
    .eq("status", "valid")
    .gte("observation_timestamp", windowStart)
    .order("observation_timestamp", { ascending: true });

  if (error) {
    console.error(
      `[trigger-evaluator] Failed to query flood snapshots for policy ${policy.id}:`,
      error.message,
    );
    return null;
  }

  const snapshotCount = snapshots?.length ?? 0;
  const expectedSnapshots = Math.floor(floodWindowHours / WEATHER_FETCH_INTERVAL_HOURS);
  const sufficiencyPercentage =
    expectedSnapshots > 0 ? (snapshotCount / expectedSnapshots) * 100 : 0;

  // Skip if < 50% expected snapshots
  if (sufficiencyPercentage < 50) {
    console.warn(
      `[trigger-evaluator] Insufficient flood data for policy ${policy.id}: ${snapshotCount}/${expectedSnapshots} snapshots (${sufficiencyPercentage.toFixed(1)}%)`,
    );
    return null;
  }

  // Sum cumulative rainfall over 48h
  const cumulativeRainfall = (snapshots ?? []).reduce(
    (sum: number, s: { value: number }) => sum + s.value,
    0,
  );

  // Trigger if above threshold
  if (cumulativeRainfall > policy.flood_threshold_mm) {
    return {
      evaluation_timestamp: new Date().toISOString(),
      oracle_snapshot_ids: (snapshots ?? []).map((s: { id: string }) => s.id),
      cumulative_rainfall_mm: cumulativeRainfall,
      threshold_mm: policy.flood_threshold_mm,
      coverage_type: "flood",
      observation_window_hours: floodWindowHours,
      data_sufficiency_percentage: Math.round(sufficiencyPercentage * 100) / 100,
    };
  }

  return null;
}

// ─── Trigger & Payout ───────────────────────────────────────────────────────

/**
 * Atomically triggers a policy and initiates payout.
 *
 * Uses atomic DB update to prevent double-pay:
 * UPDATE ... SET status='triggered', payout_tx_signature='PAYOUT_INITIATED'
 * WHERE id=$1 AND status='active' AND payout_tx_signature IS NULL RETURNING *
 *
 * Only proceeds if rows affected = 1.
 */
async function triggerPolicy(
  policy: InsurancePolicy,
  triggerDetails: TriggerDetails,
  supabase: SupabaseClient,
): Promise<boolean> {
  const now = new Date().toISOString();

  // Atomic update to prevent double-pay
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: updated, error: updateError } = await (supabase as any)
    .from("insurance_policies")
    .update({
      status: "triggered",
      payout_tx_signature: "PAYOUT_INITIATED",
      triggered_at: now,
      trigger_details: triggerDetails,
      trigger_snapshot_id: triggerDetails.oracle_snapshot_ids[0] ?? null,
      updated_at: now,
    })
    .eq("id", policy.id)
    .eq("status", "active")
    .is("payout_tx_signature", null)
    .select("*");

  if (updateError) {
    console.error(
      `[trigger-evaluator] Failed atomic update for policy ${policy.id}:`,
      updateError.message,
    );
    return false;
  }

  // If no rows affected, another evaluator already triggered it
  if (!updated || updated.length === 0) {
    console.warn(
      `[trigger-evaluator] Policy ${policy.id} already triggered by another evaluator, skipping`,
    );
    return false;
  }

  // Check Insurance Pool balance before initiating payout
  const hasBalance = await checkInsurancePoolBalance(policy.payout_amount_usdc);
  if (!hasBalance) {
    console.error(
      `[trigger-evaluator] CRITICAL: Insufficient insurance pool balance for policy ${policy.id} (payout: ${policy.payout_amount_usdc} USDC)`,
    );

    // Set payout_failed with error details
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any)
      .from("insurance_policies")
      .update({
        status: "payout_failed",
        payout_tx_signature: null,
        error_details: "insufficient_pool_balance",
        updated_at: new Date().toISOString(),
      })
      .eq("id", policy.id);

    return true; // Still counts as triggered (condition was met)
  }

  // Initiate async payout (placeholder — will be wired to insurance-solana.ts in Task 4.9)
  await initiatePayout(policy, supabase);

  return true;
}

/**
 * Checks if the Insurance Pool PDA has sufficient USDC balance for a payout.
 *
 * Placeholder: In production, this queries the Insurance_Pool_PDA USDC balance
 * via Solana RPC. For now, returns true to allow the flow to proceed.
 * Will be wired to insurance-solana.ts in Task 4.9.
 */
async function checkInsurancePoolBalance(
  _payoutAmountUsdc: number,
): Promise<boolean> {
  // TODO: Wire to insurance-solana.ts getInsurancePoolPDA() and query USDC balance
  // const [poolPDA] = getInsurancePoolPDA();
  // const poolAta = await getAssociatedTokenAddress(usdcMint, poolPDA, true);
  // const balance = await connection.getTokenAccountBalance(poolAta);
  // return balance.value.uiAmount >= payoutAmountUsdc;
  return true;
}

/**
 * Initiates an async payout for a triggered policy.
 *
 * Placeholder: Logs the payout and updates status to 'paid_out'.
 * The actual Solana interaction will be wired in Task 4.9 via
 * submitTriggerPayout() from insurance-solana.ts.
 */
async function initiatePayout(
  policy: InsurancePolicy,
  supabase: SupabaseClient,
): Promise<void> {
  console.log(
    `[trigger-evaluator] Initiating payout for policy ${policy.id}: ${policy.payout_amount_usdc} USDC to farmer ${policy.farmer_id}`,
  );

  // TODO: Wire to insurance-solana.ts submitTriggerPayout()
  // const txSignature = await submitTriggerPayout(
  //   farmerPubkey, policy.id, metricType, cumulativeValue,
  //   observationWindowHours, observationTimestamp, payoutBaseUnits
  // );

  // Placeholder: simulate successful payout
  const placeholderTxSignature = `PLACEHOLDER_PAYOUT_${policy.id}_${Date.now()}`;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: payoutError } = await (supabase as any)
    .from("insurance_policies")
    .update({
      status: "paid_out",
      payout_tx_signature: placeholderTxSignature,
      paid_out_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", policy.id);

  if (payoutError) {
    console.error(
      `[trigger-evaluator] Failed to update payout status for policy ${policy.id}:`,
      payoutError.message,
    );

    // Revert to payout_failed on DB error
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any)
      .from("insurance_policies")
      .update({
        status: "payout_failed",
        payout_tx_signature: null,
        error_details: `payout_db_update_failed: ${payoutError.message}`,
        updated_at: new Date().toISOString(),
      })
      .eq("id", policy.id);
  }
}

// ─── Retry Failed Payouts ───────────────────────────────────────────────────

/**
 * Retries failed payouts for policies with status='payout_failed' and retry_count < 3.
 * On success → 'paid_out'. On failure → increment retry_count.
 * If retry_count reaches 3 → leave as 'payout_failed' permanently, log CRITICAL.
 */
export async function retryFailedPayouts(
  supabase: SupabaseClient,
): Promise<RetryResult> {
  let retried = 0;
  let succeeded = 0;
  let permanentlyFailed = 0;

  // Query policies eligible for retry
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: failedPolicies, error: queryError } = await (supabase as any)
    .from("insurance_policies")
    .select("*")
    .eq("status", "payout_failed")
    .lt("retry_count", PAYOUT_RETRY_CONFIG.attempts);

  if (queryError) {
    console.error(
      "[trigger-evaluator] Failed to query failed payouts:",
      queryError.message,
    );
    return { retried: 0, succeeded: 0, permanentlyFailed: 0 };
  }

  if (!failedPolicies || failedPolicies.length === 0) {
    return { retried: 0, succeeded: 0, permanentlyFailed: 0 };
  }

  for (const policy of failedPolicies as InsurancePolicy[]) {
    retried++;
    const newRetryCount = policy.retry_count + 1;

    try {
      // Attempt payout again
      // TODO: Wire to insurance-solana.ts submitPayoutWithRetry()
      // const txSignature = await submitPayoutWithRetry(...)

      // Placeholder: simulate successful payout
      const placeholderTxSignature = `PLACEHOLDER_RETRY_PAYOUT_${policy.id}_${Date.now()}`;

      console.log(
        `[trigger-evaluator] Retry payout attempt ${newRetryCount} for policy ${policy.id}: ${policy.payout_amount_usdc} USDC`,
      );

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: updateError } = await (supabase as any)
        .from("insurance_policies")
        .update({
          status: "paid_out",
          payout_tx_signature: placeholderTxSignature,
          paid_out_at: new Date().toISOString(),
          retry_count: newRetryCount,
          updated_at: new Date().toISOString(),
        })
        .eq("id", policy.id);

      if (updateError) {
        throw new Error(`DB update failed: ${updateError.message}`);
      }

      succeeded++;
    } catch (err) {
      // Increment retry_count on failure
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
        .from("insurance_policies")
        .update({
          retry_count: newRetryCount,
          error_details: err instanceof Error ? err.message : String(err),
          updated_at: new Date().toISOString(),
        })
        .eq("id", policy.id);

      if (newRetryCount >= PAYOUT_RETRY_CONFIG.attempts) {
        permanentlyFailed++;
        console.error(
          `[trigger-evaluator] CRITICAL: Policy ${policy.id} permanently failed after ${PAYOUT_RETRY_CONFIG.attempts} retry attempts. Payout: ${policy.payout_amount_usdc} USDC, Farmer: ${policy.farmer_id}`,
        );
      } else {
        console.warn(
          `[trigger-evaluator] Retry ${newRetryCount}/${PAYOUT_RETRY_CONFIG.attempts} failed for policy ${policy.id}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }

  return { retried, succeeded, permanentlyFailed };
}

// ─── Chain State Reconciliation ─────────────────────────────────────────────

/**
 * Reconciles DB state with on-chain state for policies stuck in 'triggered' status.
 *
 * Queries policies where status='triggered' AND triggered_at is older than 30 minutes.
 * For each:
 * - If payout_tx_signature exists and is not 'PAYOUT_INITIATED' → on-chain PaidOut,
 *   update DB to 'paid_out'
 * - If payout_tx_signature is 'PAYOUT_INITIATED' or NULL → payout never executed,
 *   re-initiate the payout
 */
export async function reconcileChainState(
  supabase: SupabaseClient,
): Promise<ReconcileResult> {
  let checked = 0;
  let fixed = 0;

  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  // Query policies stuck in 'triggered' state for > 30 minutes
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: stuckPolicies, error: queryError } = await (supabase as any)
    .from("insurance_policies")
    .select("*")
    .eq("status", "triggered")
    .lt("triggered_at", thirtyMinutesAgo);

  if (queryError) {
    console.error(
      "[trigger-evaluator] Failed to query stuck triggered policies:",
      queryError.message,
    );
    return { checked: 0, fixed: 0 };
  }

  if (!stuckPolicies || stuckPolicies.length === 0) {
    return { checked: 0, fixed: 0 };
  }

  for (const policy of stuckPolicies as InsurancePolicy[]) {
    checked++;

    try {
      // Placeholder on-chain check: if payout_tx_signature exists and is not
      // 'PAYOUT_INITIATED', treat as on-chain PaidOut
      // TODO: Wire to actual on-chain InsurancePolicyAccount status check via
      // insurance-solana.ts when available
      const txSig = policy.payout_tx_signature;
      const isOnChainPaidOut = txSig != null && txSig !== "PAYOUT_INITIATED";

      if (isOnChainPaidOut) {
        // On-chain PaidOut but DB still 'triggered' → update DB
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error: updateError } = await (supabase as any)
          .from("insurance_policies")
          .update({
            status: "paid_out",
            paid_out_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", policy.id);

        if (updateError) {
          console.error(
            `[trigger-evaluator] Failed to reconcile policy ${policy.id} to paid_out:`,
            updateError.message,
          );
        } else {
          fixed++;
          console.log(
            `[trigger-evaluator] Reconciled policy ${policy.id}: triggered → paid_out (tx: ${txSig})`,
          );
        }
      } else {
        // On-chain still Active or payout never executed → re-initiate payout
        console.log(
          `[trigger-evaluator] Re-initiating payout for stuck policy ${policy.id}`,
        );
        await initiatePayout(policy, supabase);
        fixed++;
      }
    } catch (err) {
      console.error(
        `[trigger-evaluator] Error reconciling policy ${policy.id}:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  return { checked, fixed };
}
