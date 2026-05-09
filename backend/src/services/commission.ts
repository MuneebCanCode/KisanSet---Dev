/**
 * Commission Service — manages agent commission records and rate configuration.
 * Commission creation is a post-operation side-effect; if rate is not configured,
 * a warning is logged and null is returned (non-critical).
 *
 * Requirements: 12.1, 12.2, 12.5, 12.6, 13.1, 13.4
 */

import { createServiceRoleClient } from "../lib/supabase.js";

// ─── Types ──────────────────────────────────────────────────────────────────

export type OperationType =
  | "verification"
  | "loan_disbursement"
  | "insurance_purchase"
  | "harvest_offering"
  | "settlement";

export interface CommissionRecord {
  id: string;
  agent_id: string;
  farmer_id: string;
  operation_type: OperationType;
  reference_id: string;
  amount_usdc: number;
  status: "pending" | "paid" | "cancelled";
  created_at: string;
  paid_at: string | null;
}

export interface CommissionSummary {
  total_earned: number;
  total_pending: number;
  total_paid: number;
  count_by_operation_type: Record<string, number>;
}

export interface CommissionRateConfig {
  id: string;
  operation_type: string;
  rate_usdc: number;
  updated_at: string;
  updated_by: string | null;
}

export interface CommissionFilters {
  operation_type?: OperationType;
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
}

// ─── Commission Creation ────────────────────────────────────────────────────

/**
 * Creates a commission record for an agent operation.
 * Looks up the rate from commission_rate_config for the given operation type.
 * If rate is not found, logs a warning and returns null (non-critical).
 */
export async function create(entry: {
  agentId: string;
  farmerId: string;
  operationType: OperationType;
  referenceId: string;
}): Promise<CommissionRecord | null> {
  try {
    const supabase = createServiceRoleClient();

    // Look up rate from commission_rate_config
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: rateConfig, error: rateError } = await (supabase as any)
      .from("commission_rate_config")
      .select("rate_usdc")
      .eq("operation_type", entry.operationType)
      .single();

    if (rateError || !rateConfig) {
      console.warn(
        `[commission] Rate not configured for operation type '${entry.operationType}'. Skipping commission creation.`,
      );
      return null;
    }

    // Insert commission record with status "pending"
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: commission, error: insertError } = await (supabase as any)
      .from("agent_commissions")
      .insert({
        agent_id: entry.agentId,
        farmer_id: entry.farmerId,
        operation_type: entry.operationType,
        reference_id: entry.referenceId,
        amount_usdc: rateConfig.rate_usdc,
        status: "pending",
      })
      .select("*")
      .single();

    if (insertError) {
      console.error("[commission] Failed to create commission record:", insertError.message);
      return null;
    }

    return commission as CommissionRecord;
  } catch (err) {
    console.error(
      "[commission] Unexpected error creating commission:",
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

// ─── Commission Retrieval ───────────────────────────────────────────────────

/**
 * Retrieves commission records for an agent with optional filtering.
 * Supports filtering by operation_type and date range, ordered by created_at DESC.
 */
export async function getAgentCommissions(
  agentId: string,
  filters?: CommissionFilters,
): Promise<CommissionRecord[]> {
  const supabase = createServiceRoleClient();

  const page = filters?.page ?? 1;
  const pageSize = filters?.page_size ?? 20;
  const offset = (page - 1) * pageSize;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (supabase as any)
    .from("agent_commissions")
    .select("*")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false });

  if (filters?.operation_type) {
    query = query.eq("operation_type", filters.operation_type);
  }

  if (filters?.date_from) {
    query = query.gte("created_at", filters.date_from);
  }

  if (filters?.date_to) {
    query = query.lte("created_at", filters.date_to);
  }

  query = query.range(offset, offset + pageSize - 1);

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to fetch commissions: ${error.message}`);
  }

  return (data ?? []) as CommissionRecord[];
}

// ─── Commission Summary ─────────────────────────────────────────────────────

/**
 * Returns a summary of an agent's commissions:
 * total_earned (all non-cancelled), total_pending, total_paid, count_by_operation_type.
 */
export async function getCommissionSummary(
  agentId: string,
): Promise<CommissionSummary> {
  const supabase = createServiceRoleClient();

  // Fetch all non-cancelled commissions for the agent
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("agent_commissions")
    .select("amount_usdc, status, operation_type")
    .eq("agent_id", agentId)
    .in("status", ["pending", "paid"]);

  if (error) {
    throw new Error(`Failed to fetch commission summary: ${error.message}`);
  }

  const records = (data ?? []) as Array<{
    amount_usdc: number;
    status: string;
    operation_type: string;
  }>;

  let totalEarned = 0;
  let totalPending = 0;
  let totalPaid = 0;
  const countByOperationType: Record<string, number> = {};

  for (const record of records) {
    const amount = Number(record.amount_usdc);
    totalEarned += amount;

    if (record.status === "pending") {
      totalPending += amount;
    } else if (record.status === "paid") {
      totalPaid += amount;
    }

    countByOperationType[record.operation_type] =
      (countByOperationType[record.operation_type] ?? 0) + 1;
  }

  return {
    total_earned: Math.round(totalEarned * 100) / 100,
    total_pending: Math.round(totalPending * 100) / 100,
    total_paid: Math.round(totalPaid * 100) / 100,
    count_by_operation_type: countByOperationType,
  };
}

// ─── Rate Management ────────────────────────────────────────────────────────

/**
 * Updates the commission rate for a given operation type.
 * Used by admin endpoints.
 */
export async function updateRate(
  operationType: OperationType,
  rateUsdc: number,
  updatedBy: string,
): Promise<void> {
  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("commission_rate_config")
    .update({
      rate_usdc: rateUsdc,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy,
    })
    .eq("operation_type", operationType);

  if (error) {
    throw new Error(`Failed to update commission rate: ${error.message}`);
  }
}

/**
 * Returns all commission rate configuration records.
 */
export async function getRates(): Promise<CommissionRateConfig[]> {
  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("commission_rate_config")
    .select("*")
    .order("operation_type", { ascending: true });

  if (error) {
    throw new Error(`Failed to fetch commission rates: ${error.message}`);
  }

  return (data ?? []) as CommissionRateConfig[];
}
