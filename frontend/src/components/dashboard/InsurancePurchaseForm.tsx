"use client";

import { useCallback, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import InsuranceConfigOptions, {
  type InsuranceConfig,
} from "@/components/dashboard/InsuranceConfigOptions";
import PremiumPreviewDisplay, {
  type PremiumResult,
} from "@/components/dashboard/PremiumPreviewDisplay";
import WalletBalanceCheck from "@/components/dashboard/WalletBalanceCheck";
import { isDemoMode } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import type { LandPlot } from "@/lib/types";

interface InsurancePurchaseFormProps {
  farmerId: string;
  landPlots: LandPlot[];
  onPolicyCreated?: () => void;
}

function generateUUID(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Standalone insurance purchase flow:
 * config → premium → balance check → confirm → sign → activate
 */
export default function InsurancePurchaseForm({
  farmerId,
  landPlots,
  onPolicyCreated,
}: InsurancePurchaseFormProps) {
  const { signTransaction, connected } = useWallet();

  const [landPlotIndex, setLandPlotIndex] = useState(0);
  const [config, setConfig] = useState<InsuranceConfig>({
    coverageType: "drought",
    coverageDays: 30,
    payoutAmountUsdc: 100,
  });
  const [premium, setPremium] = useState<PremiumResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [idempotencyKey] = useState(() => generateUUID());

  const handlePremiumChange = useCallback(
    (result: PremiumResult | null) => setPremium(result),
    []
  );

  async function handleConfirm() {
    setSubmitting(true);
    setError(null);

    try {
      // Demo mode: simulate the full flow
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 2000));
        setSuccess(true);
        onPolicyCreated?.();
        return;
      }

      if (!signTransaction) {
        setError("Wallet does not support transaction signing");
        return;
      }

      if (!premium) {
        setError("Premium not calculated yet");
        return;
      }

      // Step 1: Create policy and get unsigned transaction
      const purchaseRes = await authFetch(
        "/api/insurance/purchase/standalone",
        {
          method: "POST",
          body: JSON.stringify({
            land_plot_index: landPlotIndex,
            coverage_type: config.coverageType,
            coverage_days: config.coverageDays,
            payout_amount_usdc: config.payoutAmountUsdc,
            premium_amount_usdc: premium.premium_amount_usdc,
            idempotency_key: idempotencyKey,
          }),
        }
      );

      if (!purchaseRes.ok) {
        const body = await purchaseRes.json().catch(() => ({}));
        throw new Error(body.error ?? `Purchase failed (${purchaseRes.status})`);
      }

      const { policyId, unsignedTransaction } = await purchaseRes.json();

      // Step 2: Sign the transaction
      const txBuffer = Buffer.from(unsignedTransaction, "base64");
      const tx = Transaction.from(txBuffer);

      let signedTx: Transaction;
      try {
        signedTx = await signTransaction(tx);
      } catch {
        setError("Transaction cancelled by user");
        return;
      }

      // Step 3: Submit to Solana (via wallet adapter connection)
      const { useConnection } = await import("@solana/wallet-adapter-react");
      // We can't use hooks here, so we'll submit via the API activate endpoint
      // The signed tx is sent to the backend for submission
      const serialized = signedTx
        .serialize()
        .toString("base64");

      // Step 4: Activate the policy
      const activateRes = await authFetch("/api/insurance/activate", {
        method: "POST",
        body: JSON.stringify({
          policy_id: policyId,
          solana_tx_signature: serialized,
        }),
      });

      if (!activateRes.ok) {
        const body = await activateRes.json().catch(() => ({}));
        throw new Error(
          body.error ?? `Activation failed (${activateRes.status})`
        );
      }

      setSuccess(true);
      onPolicyCreated?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred"
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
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
            Insurance Policy Created
          </p>
          <p className="text-sm text-gray-400">
            Your policy is now active. You&apos;ll be notified if weather
            conditions trigger a payout.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSuccess(false);
              onPolicyCreated?.();
            }}
            className="border-white/10 text-gray-300"
          >
            Purchase Another
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader>
        <CardTitle className="text-white">Purchase Weather Insurance</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Land Plot Selector */}
        {landPlots.length > 1 && (
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-300">
              Land Plot
            </label>
            <select
              value={landPlotIndex}
              onChange={(e) => setLandPlotIndex(Number(e.target.value))}
              className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
            >
              {landPlots.map((plot, i) => (
                <option key={plot.id} value={i} className="bg-gray-900">
                  Plot {i + 1} — {plot.crop_type} ({plot.center_lat.toFixed(2)},{" "}
                  {plot.center_lng.toFixed(2)})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Coverage Configuration */}
        <InsuranceConfigOptions value={config} onChange={setConfig} />

        {/* Premium Preview */}
        <PremiumPreviewDisplay
          config={config}
          landPlotIndex={landPlotIndex}
          onPremiumChange={handlePremiumChange}
        />

        {/* Balance Check + Confirm */}
        <WalletBalanceCheck premiumUsdc={premium?.premium_amount_usdc ?? null}>
          {({ sufficient, balance, walletConnected, loading: balLoading }) => (
            <div className="space-y-3">
              {walletConnected && balance != null && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-400">Wallet Balance</span>
                  <span
                    className={
                      sufficient ? "text-emerald" : "text-red-400"
                    }
                  >
                    {balance.toFixed(2)} USDC
                  </span>
                </div>
              )}

              {!walletConnected && !isDemoMode() && (
                <p className="text-sm text-yellow-400">
                  Connect your wallet to purchase insurance
                </p>
              )}

              {walletConnected && !sufficient && premium && !balLoading && (
                <p className="text-sm text-red-400">
                  Insufficient USDC balance for premium
                </p>
              )}

              {error && (
                <p className="text-sm text-red-400" role="alert">
                  {error}
                </p>
              )}

              <Button
                onClick={handleConfirm}
                disabled={
                  submitting ||
                  !premium ||
                  (!walletConnected && !isDemoMode()) ||
                  (!sufficient && !isDemoMode()) ||
                  balLoading
                }
                className="w-full bg-emerald text-white hover:bg-emerald-dark disabled:opacity-50"
                size="lg"
              >
                {submitting ? (
                  <span className="flex items-center gap-2">
                    <svg
                      className="h-4 w-4 animate-spin"
                      viewBox="0 0 24 24"
                      fill="none"
                    >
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
                    Processing…
                  </span>
                ) : premium ? (
                  `Confirm — ${premium.premium_amount_usdc.toFixed(2)} USDC Premium`
                ) : (
                  "Calculating premium…"
                )}
              </Button>
            </div>
          )}
        </WalletBalanceCheck>
      </CardContent>
    </Card>
  );
}
