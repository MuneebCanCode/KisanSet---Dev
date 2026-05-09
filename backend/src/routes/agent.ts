/**
 * Agent Routes — all agent-specific API endpoints.
 * Mounted under /api by index.ts, so paths here are relative (e.g., /agent/register).
 *
 * Requirements: 1.1, 1.4, 4.1, 5.1, 5.5, 5.6, 6.1, 7.1, 8.1, 9.1, 10.1, 13.2, 13.4, 16.5
 */

import { Router } from "express";
import { requireAuth } from "../services/auth.js";
import { requireAgentAuth } from "../lib/agent-auth.js";
import { createServiceRoleClient } from "../lib/supabase.js";
import * as agentService from "../services/agent.js";
import * as agentProxyService from "../services/agent-proxy.js";
import * as commissionService from "../services/commission.js";
import * as auditLogService from "../services/audit-log.js";
import {
  agentRegistrationSchema,
  agentOnboardFarmerSchema,
  agentProxyLoanSchema,
  agentProxyInsuranceSchema,
  agentProxyHarvestSchema,
  agentProxySettlementSchema,
  agentFarmerListQuerySchema,
  commissionHistoryQuerySchema,
} from "../lib/schemas.js";

const router = Router();

// ─── POST /agent/register ───────────────────────────────────────────────────

router.post("/agent/register", requireAuth, async (req, res) => {
  try {
    const parsed = agentRegistrationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
      return;
    }

    const agent = await agentService.registerAgent(req.user!.email!, parsed.data);
    res.status(201).json(agent);
  } catch (err: any) {
    if (err.statusCode === 409) {
      res.status(409).json({ error: err.message });
      return;
    }
    console.error("[agent/register] Error:", err.message);
    res.status(500).json({ error: "Failed to register agent" });
  }
});

// ─── GET /agent/me ──────────────────────────────────────────────────────────

router.get("/agent/me", requireAuth, async (req, res) => {
  try {
    const agent = await agentService.getAgentByGmail(req.user!.email!);
    if (!agent) {
      res.status(404).json({ error: "No agent registration found" });
      return;
    }
    res.status(200).json(agent);
  } catch (err: any) {
    console.error("[agent/me] Error:", err.message);
    res.status(500).json({ error: "Failed to fetch agent profile" });
  }
});

// ─── GET /agent/farmers ─────────────────────────────────────────────────────

router.get("/agent/farmers", requireAgentAuth, async (req, res) => {
  try {
    const parsed = agentFarmerListQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
      return;
    }

    const farmers = await agentProxyService.getAgentFarmers(req.agent!.id, parsed.data);
    res.status(200).json(farmers);
  } catch (err: any) {
    console.error("[agent/farmers] Error:", err.message);
    res.status(500).json({ error: "Failed to fetch farmers" });
  }
});

// ─── POST /agent/farmers/onboard ────────────────────────────────────────────

router.post("/agent/farmers/onboard", requireAgentAuth, async (req, res) => {
  try {
    const parsed = agentOnboardFarmerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
      return;
    }

    const result = await agentProxyService.onboardFarmer(req.agent!.id, parsed.data);
    res.status(201).json(result);
  } catch (err: any) {
    if (err.statusCode === 409) {
      res.status(409).json({ error: err.message });
      return;
    }
    if (err.statusCode === 403) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/onboard] Error:", err.message);
    res.status(500).json({ error: "Failed to onboard farmer" });
  }
});

// ─── GET /agent/farmers/:farmerId ───────────────────────────────────────────

router.get("/agent/farmers/:farmerId", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;

    // Validate mapping exists
    await agentProxyService.validateMapping(req.agent!.id, farmerId);

    // Fetch farmer detail
    const supabase = createServiceRoleClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: farmer, error } = await (supabase as any)
      .from("farmers")
      .select("*")
      .eq("id", farmerId)
      .single();

    if (error || !farmer) {
      res.status(404).json({ error: "Farmer not found" });
      return;
    }

    res.status(200).json(farmer);
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId] Error:", err.message);
    res.status(500).json({ error: "Failed to fetch farmer detail" });
  }
});

// ─── DELETE /agent/farmers/:farmerId/mapping ────────────────────────────────

router.delete("/agent/farmers/:farmerId/mapping", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;
    await agentProxyService.deactivateMapping(req.agent!.id, farmerId);
    res.status(200).json({ message: "Mapping deactivated" });
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId/mapping] Error:", err.message);
    res.status(500).json({ error: "Failed to deactivate mapping" });
  }
});

// ─── POST /agent/farmers/:farmerId/verify/initiate ──────────────────────────

router.post("/agent/farmers/:farmerId/verify/initiate", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;
    const session = await agentProxyService.proxyVerification(req.agent!.id, farmerId);
    res.status(201).json(session);
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId/verify/initiate] Error:", err.message);
    res.status(500).json({ error: "Failed to initiate verification" });
  }
});

// ─── POST /agent/farmers/:farmerId/loan/request ─────────────────────────────

router.post("/agent/farmers/:farmerId/loan/request", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;

    const parsed = agentProxyLoanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { loanId } = await agentProxyService.proxyLoanRequest(req.agent!.id, farmerId, parsed.data);
    // Return 202 — Solana disbursement is processing in the background
    res.status(202).json({ loanId });
  } catch (err: any) {
    if (err.statusCode) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId/loan/request] Error:", err.message);
    res.status(500).json({ error: "Failed to create loan request" });
  }
});

// ─── POST /agent/farmers/:farmerId/insurance/purchase ───────────────────────

router.post("/agent/farmers/:farmerId/insurance/purchase", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;

    const parsed = agentProxyInsuranceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
      return;
    }

    const policy = await agentProxyService.proxyInsurancePurchase(req.agent!.id, farmerId, parsed.data);
    res.status(201).json(policy);
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId/insurance/purchase] Error:", err.message);
    res.status(500).json({ error: "Failed to purchase insurance" });
  }
});

// ─── POST /agent/farmers/:farmerId/harvest/create ───────────────────────────

router.post("/agent/farmers/:farmerId/harvest/create", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;

    const parsed = agentProxyHarvestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
      return;
    }

    const offering = await agentProxyService.proxyHarvestOffering(req.agent!.id, farmerId, parsed.data);
    res.status(201).json(offering);
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId/harvest/create] Error:", err.message);
    res.status(500).json({ error: "Failed to create harvest offering" });
  }
});

// ─── POST /agent/farmers/:farmerId/harvest/settle ───────────────────────────

router.post("/agent/farmers/:farmerId/harvest/settle", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;

    const parsed = agentProxySettlementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
      return;
    }

    const settlement = await agentProxyService.proxySettlement(req.agent!.id, farmerId, parsed.data);
    res.status(201).json(settlement);
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId/harvest/settle] Error:", err.message);
    res.status(500).json({ error: "Failed to create settlement" });
  }
});

// ─── PUT /agent/farmers/:farmerId/wallet ────────────────────────────────────

router.put("/agent/farmers/:farmerId/wallet", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;
    const { walletAddress } = req.body;

    if (!walletAddress || typeof walletAddress !== "string" || walletAddress.length < 32) {
      res.status(422).json({ error: "Valid wallet address is required" });
      return;
    }

    await agentProxyService.updateFarmerWallet(req.agent!.id, farmerId, walletAddress);
    res.status(200).json({ message: "Wallet address updated" });
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId/wallet] Error:", err.message);
    res.status(500).json({ error: "Failed to update wallet address" });
  }
});

// ─── GET /agent/farmers/:farmerId/verification/latest ───────────────────────

router.get("/agent/farmers/:farmerId/verification/latest", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;
    const session = await agentProxyService.getLatestVerificationSession(req.agent!.id, farmerId);

    if (!session) {
      res.status(404).json({ error: "No completed verification session found" });
      return;
    }

    res.status(200).json(session);
  } catch (err: any) {
    if (err.statusCode === 403) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId/verification/latest] Error:", err.message);
    res.status(500).json({ error: "Failed to fetch verification session" });
  }
});

// ─── GET /agent/farmers/:farmerId/loan/status/:loanId ───────────────────────

router.get("/agent/farmers/:farmerId/loan/status/:loanId", requireAgentAuth, async (req, res) => {
  try {
    const farmerId = req.params.farmerId as string;
    const loanId = req.params.loanId as string;
    const status = await agentProxyService.getLoanStatus(req.agent!.id, farmerId, loanId);
    res.status(200).json(status);
  } catch (err: any) {
    if (err.statusCode) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error("[agent/farmers/:farmerId/loan/status] Error:", err.message);
    res.status(500).json({ error: "Failed to fetch loan status" });
  }
});

// ─── GET /agent/commissions ─────────────────────────────────────────────────

router.get("/agent/commissions", requireAgentAuth, async (req, res) => {
  try {
    const parsed = commissionHistoryQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
      return;
    }

    const commissions = await commissionService.getAgentCommissions(req.agent!.id, parsed.data);
    res.status(200).json(commissions);
  } catch (err: any) {
    console.error("[agent/commissions] Error:", err.message);
    res.status(500).json({ error: "Failed to fetch commissions" });
  }
});

// ─── GET /agent/commissions/summary ─────────────────────────────────────────

router.get("/agent/commissions/summary", requireAgentAuth, async (req, res) => {
  try {
    const summary = await commissionService.getCommissionSummary(req.agent!.id);
    res.status(200).json(summary);
  } catch (err: any) {
    console.error("[agent/commissions/summary] Error:", err.message);
    res.status(500).json({ error: "Failed to fetch commission summary" });
  }
});

// ─── GET /agent/audit-log ───────────────────────────────────────────────────

router.get("/agent/audit-log", requireAgentAuth, async (req, res) => {
  try {
    const entries = await auditLogService.getAgentAuditLog(req.agent!.id);
    res.status(200).json(entries);
  } catch (err: any) {
    console.error("[agent/audit-log] Error:", err.message);
    res.status(500).json({ error: "Failed to fetch audit log" });
  }
});

export default router;
