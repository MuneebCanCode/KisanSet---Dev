/**
 * Audit Log Service — records agent operations for transparency and compliance.
 * Audit log insertion failures are logged but never thrown (non-critical side-effect).
 *
 * Requirements: 6.4, 7.4, 8.4, 9.4, 10.4, 11.7
 */

import { createServiceRoleClient } from "../lib/supabase.js";

// ─── Types ──────────────────────────────────────────────────────────────────

export type AuditActionType =
  | "verification"
  | "loan_disbursement"
  | "insurance_purchase"
  | "harvest_offering"
  | "settlement"
  | "farmer_onboarding"
  | "mapping_change"
  | "wallet_update";

export interface AuditLogEntry {
  id: string;
  agent_id: string;
  farmer_id: string;
  action_type: AuditActionType;
  reference_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface AuditLogFilters {
  page?: number;
  page_size?: number;
}

// ─── Audit Log Insertion ────────────────────────────────────────────────────

/**
 * Inserts an entry into agent_audit_log.
 * Catches errors and logs them but does NOT throw — audit logging is non-critical.
 */
export async function log(entry: {
  agentId: string;
  farmerId: string;
  actionType: AuditActionType;
  referenceId?: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const supabase = createServiceRoleClient();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from("agent_audit_log")
      .insert({
        agent_id: entry.agentId,
        farmer_id: entry.farmerId,
        action_type: entry.actionType,
        reference_id: entry.referenceId ?? null,
        details: entry.details ?? null,
      });

    if (error) {
      console.error("[audit-log] Failed to insert audit log entry:", error.message);
    }
  } catch (err) {
    console.error(
      "[audit-log] Unexpected error inserting audit log:",
      err instanceof Error ? err.message : String(err),
    );
  }
}

// ─── Audit Log Retrieval ────────────────────────────────────────────────────

/**
 * Retrieves audit log entries for a given agent, ordered by created_at DESC.
 * Supports pagination via page and page_size filters.
 */
export async function getAgentAuditLog(
  agentId: string,
  filters?: AuditLogFilters,
): Promise<AuditLogEntry[]> {
  const supabase = createServiceRoleClient();

  const page = filters?.page ?? 1;
  const pageSize = filters?.page_size ?? 20;
  const offset = (page - 1) * pageSize;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("agent_audit_log")
    .select("*")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (error) {
    throw new Error(`Failed to fetch audit log: ${error.message}`);
  }

  return (data ?? []) as AuditLogEntry[];
}
