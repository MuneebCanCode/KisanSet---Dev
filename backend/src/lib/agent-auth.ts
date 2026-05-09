/**
 * Agent Auth Middleware — validates JWT and checks agent approval status.
 * Chains requireAuth for JWT validation, then performs agent lookup.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 11.1
 */

import type { Request, Response, NextFunction } from "express";
import { requireAuth } from "../services/auth.js";
import { createServiceRoleClient } from "../lib/supabase.js";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface AgentRecord {
  id: string;
  gmail_id: string;
  full_name: string;
  status: string;
}

// Extend Express Request to include agent
declare global {
  namespace Express {
    interface Request {
      agent?: AgentRecord;
    }
  }
}

// ─── Middleware ──────────────────────────────────────────────────────────────

/**
 * Express middleware that validates the Supabase JWT (via requireAuth),
 * then checks the agents table for an approved agent record.
 *
 * On success, attaches `req.agent` with the agent record.
 * On failure, responds with 403.
 */
export async function requireAgentAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  // First validate JWT
  requireAuth(req, res, async () => {
    try {
      // Now req.user is set, do agent lookup
      const supabase = createServiceRoleClient();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: agent, error } = await (supabase as any)
        .from("agents")
        .select("id, gmail_id, full_name, status")
        .eq("gmail_id", req.user!.email)
        .maybeSingle();

      if (error) {
        console.error("[agent-auth] Failed to query agents table:", error.message);
        res.status(500).json({ error: "Internal server error" });
        return;
      }

      if (!agent) {
        res.status(403).json({ error: "Not registered as an agent" });
        return;
      }

      if (agent.status !== "approved") {
        res.status(403).json({ error: "Agent account not approved", status: agent.status });
        return;
      }

      req.agent = agent as AgentRecord;
      next();
    } catch (err) {
      console.error("[agent-auth] Unexpected error:", err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: "Internal server error" });
    }
  });
}
