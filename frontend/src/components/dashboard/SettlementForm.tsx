"use client";

import { useCallback, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { TransactionLink } from "@/components/dashboard/HarvestShared";
import { isDemoMode } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import type { HarvestOffering, HarvestSettlement } from "@/lib/types";

interface SettlementFormProps {
  offering: HarvestOffering;
  existingSettlement?: HarvestSettlement | null;
  onSettlementComplete?: () => void;
}

type SettlementState =
  | "idle"
  | "submitting"
  | "signing_deposit"
  | "confirming_deposit"
  | "success"
  | "review_required"
  | "failed";

/**
 * Settlement form for farmers to report harvest sale data.
 * Handles review_required vs pending_deposit flows,
 * wallet signing for deposit, and Resume Deposit button.
 */
export default function SettlementForm({
  offering,
  existingSettlement,
  onSettlementComplete,
}: SettlementFormProps) {
  const { signTransaction, connected } = useWallet();

  const [actualYieldKg, setActualYieldKg] = useState(0);
  const [actualPricePerKg, setActualPricePerKg] = useState(0);
  const [proofOfSale, setProofOfSale] = useState("");
  const [state, setState] = useState<SettlementState>(
    existingSettlement?.status === "review_required"
      ? "review_required"
      : existingSettlement?.status === "pending_deposit"
        ? "idle"
        : "idle",
  );
  const [error, setError] = useState<string | null>(null);
  const [settlement, setSettlement] = useState<HarvestSettlement | null>(
    existingSettlement ?? null,
  );

  const totalRevenue = actualYieldKg * actualPricePerKg;
  const requiredDeposit =
    Math.round(totalRevenue * (offering.tokenization_percentage / 100) * 10000) /
    10000;

  // Handle deposit signing (for new settlement or resume)
  const signDeposit = useCallback(
    async (unsignedTx: string, settlementId: string) => {
      if (!signTransaction) {
        setError("Wallet does not support transaction signing");
        setState("idle");
        return;
      }

      setState("signing_deposit");

      try {
        const txBuffer = Buffer.from(unsignedTx, "base64");
        const tx = Transaction.from(txBuffer);

        let signedTx: Transaction;
        try {
          signedTx = await signTransaction(tx);
        } catch {
          setError(
            "Deposit transaction cancelled. Use 'Resume Deposit' to try again.",
          );
          setState("idle");
          return;
        }

        setState("confirming_deposit");

        const serialized = signedTx.serialize().toString("base64");

        const confirmRes = await authFetch(
          "/api/harvest/settle/confirm-deposit",
          {
            method: "POST",
            body: JSON.stringify({
              settlement_id: settlementId,
              deposit_tx_signature: serialized,
            }),
          },
        );

        if (!confirmRes.ok) {
          const body = await confirmRes.json().catch(() => ({}));
          throw new Error(
            body.error ?? `Deposit confirmation failed (${confirmRes.status})`,
          );
        }

        const confirmed = await confirmRes.json();
        setSettlement(confirmed.settlement);
        setState("success");
        onSettlementComplete?.();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Deposit failed. Try again.",
        );
        setState("idle");
      }
    },
    [signTransaction, onSettlementComplete],
  );

  // Resume deposit for existing pending_deposit settlement
  const handleResumeDeposit = useCallback(async () => {
    if (!settlement) return;
    setError(null);
    setState("submitting");

    try {
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 2000));
        setState("success");
        onSettlementComplete?.();
        return;
      }

      const res = await authFetch("/api/harvest/settle/retry-deposit", {
        method: "POST",
        body: JSON.stringify({ settlement_id: settlement.id }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Retry failed (${res.status})`);
      }

      const { unsigned_transaction } = await res.json();
      await signDeposit(unsigned_transaction, settlement.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Resume deposit failed");
      setState("idle");
    }
  }, [settlement, signDeposit, onSettlementComplete]);

  // Submit new settlement
  const handleSubmit = useCallback(async () => {
    setError(null);
    setState("submitting");

    try {
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 3000));
        setState("success");
        onSettlementComplete?.();
        return;
      }

      const res = await authFetch("/api/harvest/settle", {
        method: "POST",
        body: JSON.stringify({
          offering_id: offering.id,
          actual_yield_sold_kg: actualYieldKg,
          actual_price_per_kg_usdc: actualPricePerKg,
          proof_of_sale: proofOfSale || undefined,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Settlement failed (${res.status})`);
      }

      const data = await res.json();
      setSettlement(data.settlement);

      if (data.requires_review) {
        setState("review_required");
        return;
      }

      // Proceed to deposit signing
      if (data.unsigned_transaction) {
        await signDeposit(data.unsigned_transaction, data.settlement.id);
      } else {
        setState("success");
        onSettlementComplete?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Settlement failed");
      setState("failed");
    }
  }, [
    offering.id,
    actualYieldKg,
    actualPricePerKg,
    proofOfSale,
    signDeposit,
    onSettlementComplete,
  ]);

  // Review required state
  if (
    state === "review_required" ||
    existingSettlement?.status === "review_required"
  ) {
    return (
      <Card className="border-purple-500/20 bg-purple-500/5">
        <CardContent className="py-8 text-center space-y-3">
          <Badge
            variant="outline"
            className="bg-purple-500/20 text-purple-400 border-purple-500/30"
          >
            Under Review
          </Badge>
          <p className="text-sm text-gray-400">
            Your harvest report is under review. You will be notified once an
            operator approves your submission. No deposit is required at this
            time.
          </p>
        </CardContent>
      </Card>
    );
  }

  // Existing pending_deposit settlement — show resume button
  if (existingSettlement?.status === "pending_deposit") {
    return (
      <Card className="border-yellow-500/20 bg-yellow-500/5">
        <CardHeader>
          <CardTitle className="text-white">Deposit Required</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-white/10 bg-white/5 p-3 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">Required Deposit</span>
              <span className="text-white font-medium">
                {existingSettlement.farmer_deposit_usdc.toFixed(4)} USDC
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">Total Revenue</span>
              <span className="text-white">
                {existingSettlement.total_revenue_usdc.toFixed(4)} USDC
              </span>
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-400" role="alert">
              {error}
            </p>
          )}

          <Button
            onClick={handleResumeDeposit}
            disabled={
              state === "submitting" ||
              state === "signing_deposit" ||
              state === "confirming_deposit" ||
              (!connected && !isDemoMode())
            }
            className="w-full bg-yellow-600 text-white hover:bg-yellow-700 disabled:opacity-50"
            size="lg"
          >
            {state === "signing_deposit"
              ? "Waiting for signature…"
              : state === "confirming_deposit"
                ? "Confirming deposit…"
                : "Resume Deposit"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  // Success state
  if (state === "success") {
    return (
      <Card className="border-emerald-500/20 bg-emerald-500/5">
        <CardContent className="py-8 text-center space-y-3">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 200 }}
            className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald/20"
          >
            <span className="text-3xl">✓</span>
          </motion.div>
          <p className="text-lg font-medium text-emerald">
            Settlement Submitted
          </p>
          <p className="text-sm text-gray-400">
            Your deposit has been confirmed. The settlement is now pending
            operator review for distribution.
          </p>
          {settlement?.deposit_tx_signature && (
            <TransactionLink txSignature={settlement.deposit_tx_signature} />
          )}
        </CardContent>
      </Card>
    );
  }

  const isProcessing =
    state === "submitting" ||
    state === "signing_deposit" ||
    state === "confirming_deposit";

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader>
        <CardTitle className="text-white">Settle Offering</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Actual yield */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">
            Actual Yield Sold (kg)
          </label>
          <Input
            type="number"
            min={0}
            value={actualYieldKg || ""}
            onChange={(e) => setActualYieldKg(Number(e.target.value) || 0)}
            className="border-white/10 bg-white/5 text-white"
            disabled={isProcessing}
            aria-label="Actual yield sold in kilograms"
          />
        </div>

        {/* Actual price per kg */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">
            Actual Sale Price per kg (USDC)
          </label>
          <Input
            type="number"
            min={0}
            step={0.01}
            value={actualPricePerKg || ""}
            onChange={(e) => setActualPricePerKg(Number(e.target.value) || 0)}
            className="border-white/10 bg-white/5 text-white"
            disabled={isProcessing}
            aria-label="Actual sale price per kilogram in USDC"
          />
        </div>

        {/* Auto-calculated fields */}
        <div className="rounded-lg border border-white/10 bg-white/5 p-3 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-400">Total Revenue</span>
            <span className="text-white font-medium">
              {totalRevenue.toFixed(4)} USDC
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-400">Required Deposit</span>
            <span className="text-white font-medium">
              {requiredDeposit.toFixed(4)} USDC
            </span>
          </div>
          <p className="text-xs text-gray-500">
            Deposit = Revenue × {offering.tokenization_percentage}% tokenization
          </p>
        </div>

        {/* Proof of sale */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">
            Proof of Sale (optional)
          </label>
          <Input
            type="text"
            placeholder="Receipt reference, buyer name, etc."
            value={proofOfSale}
            onChange={(e) => setProofOfSale(e.target.value)}
            className="border-white/10 bg-white/5 text-white placeholder:text-gray-500"
            disabled={isProcessing}
            aria-label="Proof of sale reference"
          />
        </div>

        {/* Error */}
        {error && (
          <p className="text-sm text-red-400" role="alert">
            {error}
          </p>
        )}

        {/* Submit */}
        <Button
          onClick={handleSubmit}
          disabled={
            isProcessing ||
            actualYieldKg <= 0 ||
            actualPricePerKg <= 0 ||
            (!connected && !isDemoMode())
          }
          className="w-full bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
          size="lg"
        >
          {isProcessing ? (
            <span className="flex items-center gap-2">
              <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              {state === "submitting"
                ? "Submitting settlement…"
                : state === "signing_deposit"
                  ? "Waiting for deposit signature…"
                  : "Confirming deposit…"}
            </span>
          ) : (
            "Submit Settlement"
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
