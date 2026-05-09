import { Router } from "express";
import crypto from "crypto";
import { requireAuth } from "../services/auth.js";
import { validateEnv } from "../lib/env.js";
import { createServiceRoleClient } from "../lib/supabase.js";
import { uploadProofBundle } from "../services/ipfs.js";
import { mintProofOfYield } from "../services/cnft.js";
import {
  verifyConnectSchema,
  verifyStartSchema,
  verifyCompleteSchema,
  verifyFailedSchema,
  cnftRetrySchema,
} from "../lib/schemas.js";
import { SESSION_EXPIRY_MS } from "@kisanset/shared/constants.js";
import type { AiResult, GeoResult, LivenessResult, ProofBundle } from "@kisanset/shared/types.js";

const router = Router();

// ─── POST /api/verify/initiate ──────────────────────────────────────────────

router.post("/verify/initiate", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;
  const serviceClient = createServiceRoleClient();

  let { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id, profile_complete, full_name, phone_number, kast_wallet_address, land_plots")
    .eq("gmail_id", user.email)
    .single();

  // Auto-create farmer record if it doesn't exist (defensive fallback
  // in case the auth callback upsert failed silently)
  if (farmerError || !farmer) {
    const { data: newFarmer, error: insertError } = await serviceClient
      .from("farmers")
      .upsert({ gmail_id: user.email }, { onConflict: "gmail_id" })
      .select("id, profile_complete, full_name, phone_number, kast_wallet_address, land_plots")
      .single();

    if (insertError || !newFarmer) {
      console.error("Failed to create farmer record:", insertError?.message);
      res.status(404).json({
        error: "Farmer profile not found. Please complete your profile at /profile first.",
        redirect: "/profile",
      });
      return;
    }
    farmer = newFarmer;
  }

  if (!farmer.profile_complete) {
    const missingFields: string[] = [];
    if (!farmer.full_name) missingFields.push("full_name");
    if (!farmer.phone_number) missingFields.push("phone_number");
    if (!farmer.kast_wallet_address) missingFields.push("kast_wallet_address");
    if (!farmer.land_plots || (Array.isArray(farmer.land_plots) && farmer.land_plots.length === 0)) {
      missingFields.push("land_plots");
    }

    res.status(422).json({
      error: "Profile incomplete. Please complete your profile before starting verification.",
      missingFields,
    });
    return;
  }

  const sessionToken = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_EXPIRY_MS).toISOString();

  const { data: session, error: insertError } = await serviceClient
    .from("verification_sessions")
    .insert({
      farmer_id: farmer.id,
      session_token: sessionToken,
      desktop_gmail: user.email,
      status: "pending",
      expires_at: expiresAt,
    })
    .select("id")
    .single();

  if (insertError || !session) {
    console.error("Failed to create verification session:", insertError?.message);
    res.status(500).json({ error: "Failed to create verification session" });
    return;
  }

  res.status(200).json({ sessionId: session.id, sessionToken });
});

// ─── POST /api/verify/connect ───────────────────────────────────────────────

router.post("/verify/connect", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = verifyConnectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { sessionToken } = parsed.data;
  const serviceClient = createServiceRoleClient();

  const { data: session, error: sessionError } = await serviceClient
    .from("verification_sessions")
    .select("id, farmer_id, desktop_gmail, status, expires_at")
    .eq("session_token", sessionToken)
    .single();

  if (sessionError || !session) {
    res.status(404).json({ error: "Verification session not found" });
    return;
  }

  if (new Date(session.expires_at) < new Date()) {
    res.status(410).json({ error: "Session has expired. Please start a new verification from the desktop." });
    return;
  }

  if (session.status !== "pending") {
    res.status(409).json({ error: "Session is no longer available for connection", currentStatus: session.status });
    return;
  }

  if (user.email !== session.desktop_gmail) {
    res.status(403).json({ error: "Identity mismatch: the same Google account must be used on both devices" });
    return;
  }

  const { error: updateError } = await serviceClient
    .from("verification_sessions")
    .update({
      status: "mobile_connected",
      mobile_gmail: user.email,
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.id);

  if (updateError) {
    console.error("Failed to update session:", updateError.message);
    res.status(500).json({ error: "Failed to connect mobile device" });
    return;
  }

  const { data: updatedSession } = await serviceClient
    .from("verification_sessions")
    .select("*")
    .eq("id", session.id)
    .single();

  const { data: farmer } = await serviceClient
    .from("farmers")
    .select("land_plots")
    .eq("id", session.farmer_id)
    .single();

  res.status(200).json({
    session: updatedSession,
    landPlots: farmer?.land_plots ?? [],
  });
});

// ─── POST /api/verify/start ─────────────────────────────────────────────────

router.post("/verify/start", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = verifyStartSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { sessionId } = parsed.data;
  const serviceClient = createServiceRoleClient();

  const { data: session, error: sessionError } = await serviceClient
    .from("verification_sessions")
    .select("id, mobile_gmail, status")
    .eq("id", sessionId)
    .single();

  if (sessionError || !session) {
    res.status(404).json({ error: "Verification session not found" });
    return;
  }

  if (user.email !== session.mobile_gmail) {
    res.status(403).json({ error: "Identity mismatch: only the connected mobile device can start verification" });
    return;
  }

  if (session.status !== "mobile_connected") {
    res.status(409).json({ error: "Session is not in the correct state to start verification", currentStatus: session.status });
    return;
  }

  const { error: updateError } = await serviceClient
    .from("verification_sessions")
    .update({
      status: "verifying",
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId);

  if (updateError) {
    console.error("Failed to update session status:", updateError.message);
    res.status(500).json({ error: "Failed to start verification" });
    return;
  }

  res.status(200).json({ success: true });
});

// ─── POST /api/verify/complete ──────────────────────────────────────────────

router.post("/verify/complete", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = verifyCompleteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { sessionId, imageBlob } = parsed.data;
  const aiResult = parsed.data.aiResult as unknown as AiResult;
  const geoResult = parsed.data.geoResult as unknown as GeoResult;
  const livenessResult = parsed.data.livenessResult as unknown as LivenessResult;

  const serviceClient = createServiceRoleClient();

  const { data: session, error: sessionError } = await serviceClient
    .from("verification_sessions")
    .select("*")
    .eq("id", sessionId)
    .single();

  if (sessionError || !session) {
    res.status(404).json({ error: "Verification session not found" });
    return;
  }

  if (user.email !== session.desktop_gmail && user.email !== session.mobile_gmail) {
    res.status(403).json({ error: "Identity mismatch: your account does not match this session" });
    return;
  }

  const proofBundle: ProofBundle = {
    version: "1.0",
    sessionId,
    farmerId: session.farmer_id,
    timestamp: new Date().toISOString(),
    image: imageBlob,
    aiResult,
    geoResult,
    livenessResult,
  };

  let ipfsHash: string;
  try {
    ipfsHash = await uploadProofBundle(proofBundle);
  } catch (error) {
    console.error("IPFS upload failed:", error);
    res.status(500).json({ error: "Failed to upload proof bundle to IPFS" });
    return;
  }

  await serviceClient
    .from("verification_sessions")
    .update({
      ipfs_hash: ipfsHash,
      ai_result: aiResult,
      geo_result: geoResult,
      liveness_result: livenessResult,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId);

  const { data: farmer } = await serviceClient
    .from("farmers")
    .select("kast_wallet_address")
    .eq("id", session.farmer_id)
    .single();

  try {
    const cnftMintAddress = await mintProofOfYield(ipfsHash, farmer!.kast_wallet_address);

    await serviceClient
      .from("verification_sessions")
      .update({
        cnft_mint_address: cnftMintAddress,
        status: "complete",
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    res.status(200).json({ ipfsHash, cnftMintAddress });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown cNFT minting error";
    console.error("cNFT minting failed:", errorMessage);

    await serviceClient
      .from("verification_sessions")
      .update({
        status: "cnft_failed",
        error_details: errorMessage,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    res.status(500).json({ error: "cNFT minting failed", details: errorMessage, ipfsHash });
  }
});

// ─── POST /api/verify/failed ────────────────────────────────────────────────

router.post("/verify/failed", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = verifyFailedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { sessionId, failedChecks, checkResults } = parsed.data;
  const serviceClient = createServiceRoleClient();

  const { data: session, error: sessionError } = await serviceClient
    .from("verification_sessions")
    .select("id, desktop_gmail, mobile_gmail")
    .eq("id", sessionId)
    .single();

  if (sessionError || !session) {
    res.status(404).json({ error: "Verification session not found" });
    return;
  }

  if (user.email !== session.desktop_gmail && user.email !== session.mobile_gmail) {
    res.status(403).json({ error: "Identity mismatch: your account does not match this session" });
    return;
  }

  const errorDetails = JSON.stringify({
    failedChecks,
    checkResults,
    failedAt: new Date().toISOString(),
  });

  const { error: updateError } = await serviceClient
    .from("verification_sessions")
    .update({
      status: "failed",
      error_details: errorDetails,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId);

  if (updateError) {
    console.error("Failed to update session status:", updateError.message);
    res.status(500).json({ error: "Failed to update session status" });
    return;
  }

  res.status(200).json({ success: true });
});

// ─── POST /api/verify/cnft-retry ────────────────────────────────────────────

router.post("/verify/cnft-retry", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = cnftRetrySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { sessionId } = parsed.data;
  const serviceClient = createServiceRoleClient();

  const { data: session, error: sessionError } = await serviceClient
    .from("verification_sessions")
    .select("id, farmer_id, desktop_gmail, mobile_gmail, ipfs_hash, status")
    .eq("id", sessionId)
    .single();

  if (sessionError || !session) {
    res.status(404).json({ error: "Verification session not found" });
    return;
  }

  if (user.email !== session.desktop_gmail && user.email !== session.mobile_gmail) {
    res.status(403).json({ error: "Identity mismatch: your account does not match this session" });
    return;
  }

  if (!session.ipfs_hash) {
    await serviceClient
      .from("verification_sessions")
      .update({
        status: "failed",
        error_details: "IPFS upload must be retried first — no ipfs_hash found",
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    res.status(422).json({ error: "IPFS upload must be retried first. Please start a new verification." });
    return;
  }

  const { data: farmer } = await serviceClient
    .from("farmers")
    .select("kast_wallet_address")
    .eq("id", session.farmer_id)
    .single();

  try {
    const cnftMintAddress = await mintProofOfYield(session.ipfs_hash, farmer!.kast_wallet_address);

    await serviceClient
      .from("verification_sessions")
      .update({
        cnft_mint_address: cnftMintAddress,
        status: "complete",
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    res.status(200).json({ cnftMintAddress });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown cNFT minting error";
    console.error("cNFT retry minting failed:", errorMessage);

    await serviceClient
      .from("verification_sessions")
      .update({
        error_details: errorMessage,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    res.status(500).json({ error: "cNFT minting failed", details: errorMessage });
  }
});

export default router;
