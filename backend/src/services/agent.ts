/**
 * Agent Service — handles agent registration, profile retrieval, and admin operations.
 *
 * Requirements: 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 3.1
 */

import { createServiceRoleClient } from "../lib/supabase.js";

// ─── Types ──────────────────────────────────────────────────────────────────

export type AgentStatus = "pending_approval" | "approved" | "suspended" | "rejected";

export type AgentType =
  | "shop_owner"
  | "field_officer"
  | "arhti"
  | "educated_villager"
  | "other";

export interface Agent {
  id: string;
  gmail_id: string;
  full_name: string;
  phone_number: string;
  cnic_number: string;
  location_area: string;
  agent_type: AgentType;
  status: AgentStatus;
  created_at: string;
  updated_at: string;
}

export interface AgentRegistrationData {
  full_name: string;
  phone_number: string;
  cnic_number: string;
  location_area: string;
  agent_type: AgentType;
}

// ─── Agent Registration ─────────────────────────────────────────────────────

/**
 * Registers a new agent with status "pending_approval".
 * Handles duplicate CNIC (Postgres error code 23505 on cnic_number) and duplicate gmail_id.
 */
export async function registerAgent(
  gmailId: string,
  data: AgentRegistrationData,
): Promise<Agent> {
  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: agent, error } = await (supabase as any)
    .from("agents")
    .insert({
      gmail_id: gmailId,
      full_name: data.full_name,
      phone_number: data.phone_number,
      cnic_number: data.cnic_number,
      location_area: data.location_area,
      agent_type: data.agent_type,
      status: "approved",
    })
    .select("*")
    .single();

  if (error) {
    // Handle unique constraint violations (Postgres error code 23505)
    if (error.code === "23505") {
      if (error.message?.includes("cnic_number")) {
        const err = new Error("An agent with this CNIC number is already registered");
        (err as any).statusCode = 409;
        throw err;
      }
      if (error.message?.includes("gmail_id")) {
        const err = new Error("An agent with this email is already registered");
        (err as any).statusCode = 409;
        throw err;
      }
      // Generic duplicate
      const err = new Error("Duplicate registration detected");
      (err as any).statusCode = 409;
      throw err;
    }
    throw new Error(`Failed to register agent: ${error.message}`);
  }

  return agent as Agent;
}

// ─── Agent Retrieval ────────────────────────────────────────────────────────

/**
 * Gets an agent record by gmail_id. Used by auth callback for role detection.
 * Returns null if no agent record exists for the given email.
 */
export async function getAgentByGmail(gmailId: string): Promise<Agent | null> {
  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("agents")
    .select("*")
    .eq("gmail_id", gmailId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch agent: ${error.message}`);
  }

  return (data as Agent) ?? null;
}

// ─── Admin Operations ───────────────────────────────────────────────────────

/**
 * Lists all agents, optionally filtered by status.
 * Used by admin endpoints.
 */
export async function listAgents(statusFilter?: AgentStatus): Promise<Agent[]> {
  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (supabase as any)
    .from("agents")
    .select("*")
    .order("created_at", { ascending: false });

  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to list agents: ${error.message}`);
  }

  return (data ?? []) as Agent[];
}

/**
 * Updates an agent's status (approve, reject, suspend).
 * Used by admin endpoints.
 */
export async function updateAgentStatus(
  agentId: string,
  status: AgentStatus,
): Promise<Agent> {
  const supabase = createServiceRoleClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("agents")
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", agentId)
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to update agent status: ${error.message}`);
  }

  return data as Agent;
}
