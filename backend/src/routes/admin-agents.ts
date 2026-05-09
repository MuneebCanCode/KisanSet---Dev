/**
 * Admin Agent Routes — admin-only endpoints for agent management.
 * Mounted under /api by index.ts, so paths here are relative (e.g., /admin/agents).
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 12.5
 */

import { Router } from "express";
import { requireAdminApiKey } from "../lib/admin-auth.js";
import * as agentService from "../services/agent.js";
import * as commissionService from "../services/commission.js";
import { updateCommissionRateSchema } from "../lib/schemas.js";
import type { AgentStatus } from "../services/agent.js";

const router = Router();

// ─── GET /admin/agents ──────────────────────────────────────────────────────

router.get("/admin/agents", requireAdminApiKey, async (req, res) => {
  try {
    const statusFilter = req.query.status as AgentStatus | undefined;
    const agents = await agentService.listAgents(statusFilter);
    res.status(200).json(agents);
  } catch (err: any) {
    console.error("[admin/agents] Error:", err.message);
    res.status(500).json({ error: "Failed to list agents" });
  }
});

// ─── PATCH /admin/agents/:agentId/approve ───────────────────────────────────

router.patch("/admin/agents/:agentId/approve", requireAdminApiKey, async (req, res) => {
  try {
    const agentId = req.params.agentId as string;
    const agent = await agentService.updateAgentStatus(agentId, "approved");
    res.status(200).json(agent);
  } catch (err: any) {
    console.error("[admin/agents/:agentId/approve] Error:", err.message);
    res.status(500).json({ error: "Failed to approve agent" });
  }
});

// ─── PATCH /admin/agents/:agentId/reject ────────────────────────────────────

router.patch("/admin/agents/:agentId/reject", requireAdminApiKey, async (req, res) => {
  try {
    const agentId = req.params.agentId as string;
    const agent = await agentService.updateAgentStatus(agentId, "rejected");
    res.status(200).json(agent);
  } catch (err: any) {
    console.error("[admin/agents/:agentId/reject] Error:", err.message);
    res.status(500).json({ error: "Failed to reject agent" });
  }
});

// ─── PATCH /admin/agents/:agentId/suspend ───────────────────────────────────

router.patch("/admin/agents/:agentId/suspend", requireAdminApiKey, async (req, res) => {
  try {
    const agentId = req.params.agentId as string;
    const agent = await agentService.updateAgentStatus(agentId, "suspended");
    res.status(200).json(agent);
  } catch (err: any) {
    console.error("[admin/agents/:agentId/suspend] Error:", err.message);
    res.status(500).json({ error: "Failed to suspend agent" });
  }
});

// ─── PUT /admin/commission-rates ────────────────────────────────────────────

router.put("/admin/commission-rates", requireAdminApiKey, async (req, res) => {
  try {
    const parsed = updateCommissionRateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { operation_type, rate_usdc } = parsed.data;
    await commissionService.updateRate(operation_type, rate_usdc, "admin");
    res.status(200).json({ message: "Commission rate updated", operation_type, rate_usdc });
  } catch (err: any) {
    console.error("[admin/commission-rates] Error:", err.message);
    res.status(500).json({ error: "Failed to update commission rate" });
  }
});

// ─── GET /admin/commission-rates ────────────────────────────────────────────

router.get("/admin/commission-rates", requireAdminApiKey, async (req, res) => {
  try {
    const rates = await commissionService.getRates();
    res.status(200).json(rates);
  } catch (err: any) {
    console.error("[admin/commission-rates] Error:", err.message);
    res.status(500).json({ error: "Failed to fetch commission rates" });
  }
});

export default router;
