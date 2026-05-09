import { Router } from "express";
import { requireAuth } from "../services/auth.js";
import { validateEnv } from "../lib/env.js";
import { createServiceRoleClient } from "../lib/supabase.js";
import { disburseLoan, markRepaid } from "../services/solana.js";
import { loanRequestSchema, loanRepaidSchema } from "../lib/schemas.js";
import { usdcToBaseUnits, DEFAULT_LOAN_REPAYMENT_DAYS } from "@kisanset/shared/constants.js";

const router = Router();

// ─── POST /api/loan/request ─────────────────────────────────────────────────

router.post("/loan/request", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = loanRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { farmerId, verificationSessionId, amountUsdc } = parsed.data;
  const serviceClient = createServiceRoleClient();

  // Verify the farmer belongs to the authenticated user
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id, kast_wallet_address")
    .eq("id", farmerId)
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(403).json({ error: "Farmer not found or does not belong to authenticated user" });
    return;
  }

  // Check verification session is "complete" with valid cnft_mint_address
  const { data: session, error: sessionError } = await serviceClient
    .from("verification_sessions")
    .select("id, farmer_id, status, cnft_mint_address, ipfs_hash")
    .eq("id", verificationSessionId)
    .single();

  if (sessionError || !session) {
    res.status(404).json({ error: "Verification session not found" });
    return;
  }

  if (session.status !== "complete" || !session.cnft_mint_address) {
    res.status(422).json({ error: "Verification session is not complete or missing cNFT mint address" });
    return;
  }

  if (session.farmer_id !== farmerId) {
    res.status(403).json({ error: "Verification session does not belong to this farmer" });
    return;
  }

  // Check no existing pending/disbursed loan for this session
  const { data: existingLoan } = await serviceClient
    .from("loans")
    .select("id, status")
    .eq("verification_session_id", verificationSessionId)
    .in("status", ["pending", "disbursed"])
    .maybeSingle();

  if (existingLoan) {
    res.status(409).json({ error: "A loan already exists for this verification session", existingLoanId: existingLoan.id });
    return;
  }

  const amountBaseUnits = usdcToBaseUnits(amountUsdc);

  // Create pending loan record
  const { data: loan, error: insertError } = await serviceClient
    .from("loans")
    .insert({
      farmer_id: farmerId,
      verification_session_id: verificationSessionId,
      amount_usdc: amountUsdc,
      status: "pending",
    })
    .select("id")
    .single();

  if (insertError || !loan) {
    if (insertError?.code === "23505") {
      res.status(409).json({ error: "A loan already exists for this verification session" });
      return;
    }
    console.error("Failed to create loan record:", insertError?.message);
    res.status(500).json({ error: "Failed to create loan record" });
    return;
  }

  const loanId = loan.id;

  // Return 202 immediately, then process the Solana transaction in the background
  res.status(202).json({ loanId });

  // Background task: submit DisburseLoan instruction
  (async () => {
    try {
      const txSignature = await disburseLoan(
        farmer.kast_wallet_address,
        amountBaseUnits,
        session.ipfs_hash!
      );

      const repaymentDays = parseInt(
        process.env.LOAN_REPAYMENT_DAYS ?? String(DEFAULT_LOAN_REPAYMENT_DAYS),
        10
      );
      const disbursedAt = new Date();
      const dueDate = new Date(disbursedAt);
      dueDate.setDate(dueDate.getDate() + repaymentDays);

      await serviceClient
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
      console.error("[loan/request] DisburseLoan failed:", errorMessage);

      await serviceClient
        .from("loans")
        .update({
          status: "tx_failed",
          error_details: errorMessage,
        })
        .eq("id", loanId);
    }
  })();
});

// ─── POST /api/loan/repaid ──────────────────────────────────────────────────

router.post("/loan/repaid", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;

  const parsed = loanRepaidSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors });
    return;
  }

  const { loanId, loanAccountAddress } = parsed.data;
  const serviceClient = createServiceRoleClient();

  const { data: loan, error: loanError } = await serviceClient
    .from("loans")
    .select("id, farmer_id, status")
    .eq("id", loanId)
    .single();

  if (loanError || !loan) {
    res.status(404).json({ error: "Loan not found" });
    return;
  }

  const { data: farmer } = await serviceClient
    .from("farmers")
    .select("id, kast_wallet_address")
    .eq("id", loan.farmer_id)
    .eq("gmail_id", user.email)
    .single();

  if (!farmer) {
    res.status(403).json({ error: "You do not have permission to update this loan" });
    return;
  }

  if (loan.status !== "disbursed") {
    res.status(422).json({ error: "Only disbursed loans can be marked as repaid", currentStatus: loan.status });
    return;
  }

  try {
    await markRepaid(farmer.kast_wallet_address, loanAccountAddress);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown Solana transaction error";
    console.error("[loan/repaid] MarkRepaid instruction failed:", errorMessage);
    res.status(500).json({ error: "Failed to mark loan as repaid on-chain", details: errorMessage });
    return;
  }

  const { error: updateError } = await serviceClient
    .from("loans")
    .update({ status: "repaid" })
    .eq("id", loanId);

  if (updateError) {
    console.error("Failed to update loan status:", updateError.message);
    res.status(500).json({ error: "Loan marked as repaid on-chain but failed to update database" });
    return;
  }

  res.status(200).json({ message: "Loan marked as repaid" });
});

// ─── POST /api/loan/retry/:loanId ──────────────────────────────────────────

router.post("/loan/retry/:loanId", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;
  const { loanId } = req.params;

  if (!loanId) {
    res.status(400).json({ error: "Loan ID is required" });
    return;
  }

  const serviceClient = createServiceRoleClient();

  const { data: loan, error: loanError } = await serviceClient
    .from("loans")
    .select("id, farmer_id, verification_session_id, amount_usdc, status")
    .eq("id", loanId)
    .single();

  if (loanError || !loan) {
    res.status(404).json({ error: "Loan not found" });
    return;
  }

  const { data: farmer } = await serviceClient
    .from("farmers")
    .select("id, kast_wallet_address")
    .eq("id", loan.farmer_id)
    .eq("gmail_id", user.email)
    .single();

  if (!farmer) {
    res.status(403).json({ error: "You do not have permission to retry this loan" });
    return;
  }

  if (loan.status !== "pending" && loan.status !== "tx_failed") {
    res.status(422).json({ error: "Only pending or failed loans can be retried", currentStatus: loan.status });
    return;
  }

  const { data: session } = await serviceClient
    .from("verification_sessions")
    .select("ipfs_hash")
    .eq("id", loan.verification_session_id)
    .single();

  if (!session?.ipfs_hash) {
    res.status(422).json({ error: "Verification session missing IPFS hash" });
    return;
  }

  const amountBaseUnits = usdcToBaseUnits(loan.amount_usdc);

  // Return 202 immediately, then process the Solana transaction in the background
  res.status(202).json({ loanId });

  // Background task: re-submit DisburseLoan instruction
  (async () => {
    try {
      const txSignature = await disburseLoan(
        farmer.kast_wallet_address,
        amountBaseUnits,
        session.ipfs_hash!
      );

      const repaymentDays = parseInt(
        process.env.LOAN_REPAYMENT_DAYS ?? String(DEFAULT_LOAN_REPAYMENT_DAYS),
        10
      );
      const disbursedAt = new Date();
      const dueDate = new Date(disbursedAt);
      dueDate.setDate(dueDate.getDate() + repaymentDays);

      await serviceClient
        .from("loans")
        .update({
          status: "disbursed",
          solana_tx_signature: txSignature,
          disbursed_at: disbursedAt.toISOString(),
          due_date: dueDate.toISOString(),
          error_details: null,
        })
        .eq("id", loanId);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown Solana transaction error";
      console.error("[loan/retry] DisburseLoan failed:", errorMessage);

      await serviceClient
        .from("loans")
        .update({
          status: "tx_failed",
          error_details: errorMessage,
        })
        .eq("id", loanId);
    }
  })();
});

// ─── GET /api/loan/history ──────────────────────────────────────────────────

router.get("/loan/history", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;
  const serviceClient = createServiceRoleClient();

  // Verify farmer
  const { data: farmer, error: farmerError } = await serviceClient
    .from("farmers")
    .select("id")
    .eq("gmail_id", user.email)
    .single();

  if (farmerError || !farmer) {
    res.status(404).json({ error: "Farmer not found" });
    return;
  }

  // Fetch all loans for the farmer
  const { data: loans, error: loanError } = await serviceClient
    .from("loans")
    .select("id, farmer_id, verification_session_id, amount_usdc, solana_tx_signature, status, created_at, disbursed_at, due_date, error_details")
    .eq("farmer_id", farmer.id)
    .order("created_at", { ascending: false });

  if (loanError) {
    console.error("Failed to fetch loans:", loanError.message);
    res.status(500).json({ error: "Failed to fetch loan history" });
    return;
  }

  if (!loans || loans.length === 0) {
    res.status(200).json({ loans: [] });
    return;
  }

  // LEFT JOIN: fetch insurance policies linked to these loans
  const loanIds = loans.map((l: { id: string }) => l.id);
  const { data: insurancePolicies } = await serviceClient
    .from("insurance_policies")
    .select("id, loan_id, coverage_type, coverage_days, payout_amount_usdc, premium_amount_usdc, status, activated_at, expires_at")
    .in("loan_id", loanIds);

  // Build a map of loan_id → insurance_policy
  const insuranceByLoanId = new Map<string, unknown>();
  if (insurancePolicies) {
    for (const policy of insurancePolicies) {
      insuranceByLoanId.set(policy.loan_id, policy);
    }
  }

  // Merge loans with insurance data
  const result = loans.map((loan: Record<string, unknown>) => ({
    id: loan.id,
    status: loan.status,
    amountUsdc: loan.amount_usdc,
    txSignature: loan.solana_tx_signature,
    createdAt: loan.created_at,
    disbursedAt: loan.disbursed_at,
    dueDate: loan.due_date,
    errorDetails: loan.error_details,
    verificationSessionId: loan.verification_session_id,
    insurance_policy: insuranceByLoanId.get(loan.id as string) ?? null,
  }));

  res.status(200).json({ loans: result });
});

// ─── GET /api/loan/status/:loanId ──────────────────────────────────────────

router.get("/loan/status/:loanId", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;
  const { loanId } = req.params;

  if (!loanId) {
    res.status(400).json({ error: "Loan ID is required" });
    return;
  }

  const serviceClient = createServiceRoleClient();

  const { data: loan, error: loanError } = await serviceClient
    .from("loans")
    .select("id, farmer_id, verification_session_id, amount_usdc, solana_tx_signature, status, created_at, disbursed_at, due_date, error_details")
    .eq("id", loanId)
    .single();

  if (loanError || !loan) {
    res.status(404).json({ error: "Loan not found" });
    return;
  }

  const { data: farmer } = await serviceClient
    .from("farmers")
    .select("id")
    .eq("id", loan.farmer_id)
    .eq("gmail_id", user.email)
    .single();

  if (!farmer) {
    res.status(403).json({ error: "You do not have permission to view this loan" });
    return;
  }

  // Fetch linked insurance policy if present
  const { data: insurancePolicy } = await serviceClient
    .from("insurance_policies")
    .select("id, coverage_type, coverage_days, payout_amount_usdc, premium_amount_usdc, status, activated_at, expires_at")
    .eq("loan_id", loanId)
    .maybeSingle();

  res.status(200).json({
    id: loan.id,
    status: loan.status,
    amountUsdc: loan.amount_usdc,
    txSignature: loan.solana_tx_signature,
    createdAt: loan.created_at,
    disbursedAt: loan.disbursed_at,
    dueDate: loan.due_date,
    errorDetails: loan.error_details,
    verificationSessionId: loan.verification_session_id,
    insurance_policy: insurancePolicy ?? null,
  });
});

export default router;
