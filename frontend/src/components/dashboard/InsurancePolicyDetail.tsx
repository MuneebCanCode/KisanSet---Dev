"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  CoverageTypeBadge,
  PolicyStatusBadge,
  PayoutNotificationBanner,
  WeatherConditionSummary,
} from "@/components/dashboard/InsuranceShared";
import WeatherHistoryChart from "@/components/dashboard/WeatherHistoryChart";
import { isDemoMode, DEMO_WEATHER_SNAPSHOTS } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import type { InsurancePolicy, WeatherSnapshot } from "@/lib/types";

interface InsurancePolicyDetailProps {
  policy: InsurancePolicy;
  onBack: () => void;
  onCancelled?: () => void;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Full policy detail view with weather chart, conditions, and actions.
 */
export default function InsurancePolicyDetail({
  policy,
  onBack,
  onCancelled,
}: InsurancePolicyDetailProps) {
  const [snapshots, setSnapshots] = useState<WeatherSnapshot[]>([]);
  const [loadingWeather, setLoadingWeather] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const network =
    typeof window !== "undefined"
      ? (process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet")
      : "devnet";

  useEffect(() => {
    if (isDemoMode()) {
      setSnapshots(DEMO_WEATHER_SNAPSHOTS);
      setLoadingWeather(false);
      return;
    }

    authFetch(`/api/insurance/weather/${policy.id}`)
      .then((res) => (res.ok ? res.json() : { snapshots: [] }))
      .then((data) => setSnapshots(data.snapshots ?? []))
      .catch(() => setSnapshots([]))
      .finally(() => setLoadingWeather(false));
  }, [policy.id]);

  async function handleCancel() {
    setCancelling(true);
    setCancelError(null);

    try {
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 1000));
        onCancelled?.();
        return;
      }

      const res = await authFetch(`/api/insurance/cancel/${policy.id}`, {
        method: "POST",
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Cancel failed (${res.status})`);
      }

      onCancelled?.();
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Failed to cancel policy"
      );
    } finally {
      setCancelling(false);
    }
  }

  // Determine threshold for chart
  const chartThreshold =
    policy.coverage_type === "flood"
      ? policy.flood_threshold_mm
      : policy.drought_threshold_mm;
  const chartThresholdLabel =
    policy.coverage_type === "flood" ? "Flood Threshold" : "Drought Threshold";

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-4"
    >
      {/* Back button */}
      <Button
        variant="ghost"
        size="sm"
        onClick={onBack}
        className="text-gray-400 hover:text-white"
      >
        ← Back to Policies
      </Button>

      {/* Payout notification */}
      <PayoutNotificationBanner
        status={policy.status}
        payoutAmount={policy.payout_amount_usdc}
        txSignature={policy.payout_tx_signature}
      />

      {/* Policy details card */}
      <Card className="border-white/10 bg-white/5">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-white">Policy Details</CardTitle>
            <div className="flex items-center gap-2">
              <CoverageTypeBadge type={policy.coverage_type} />
              <PolicyStatusBadge status={policy.status} />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-gray-500">Payout Amount</p>
              <p className="text-white font-medium">
                {policy.payout_amount_usdc} USDC
              </p>
            </div>
            <div>
              <p className="text-gray-500">Premium Paid</p>
              <p className="text-white font-medium">
                {policy.premium_amount_usdc} USDC
              </p>
            </div>
            <div>
              <p className="text-gray-500">Coverage Period</p>
              <p className="text-white font-medium">
                {policy.coverage_days} days
              </p>
            </div>
            <div>
              <p className="text-gray-500">Region</p>
              <p className="text-white font-medium">
                {policy.weather_region_id ?? "—"}
              </p>
            </div>
            <div>
              <p className="text-gray-500">Activated</p>
              <p className="text-white">{formatDate(policy.activated_at)}</p>
            </div>
            <div>
              <p className="text-gray-500">Expires</p>
              <p className="text-white">{formatDate(policy.expires_at)}</p>
            </div>
            {policy.drought_threshold_mm != null && (
              <div>
                <p className="text-gray-500">Drought Threshold</p>
                <p className="text-white">{policy.drought_threshold_mm} mm</p>
              </div>
            )}
            {policy.flood_threshold_mm != null && (
              <div>
                <p className="text-gray-500">Flood Threshold</p>
                <p className="text-white">{policy.flood_threshold_mm} mm</p>
              </div>
            )}
          </div>

          {/* Solana Explorer link */}
          {policy.payout_tx_signature && (
            <div>
              <p className="text-xs text-gray-500 mb-1">Payout Transaction</p>
              <a
                href={`https://explorer.solana.com/tx/${policy.payout_tx_signature}?cluster=${network}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-solana-purple hover:underline"
              >
                {policy.payout_tx_signature.slice(0, 16)}… →
              </a>
            </div>
          )}

          {/* Cancel button for pending policies */}
          {policy.status === "pending" && (
            <div className="border-t border-white/10 pt-4">
              {cancelError && (
                <p className="mb-2 text-sm text-red-400">{cancelError}</p>
              )}
              <Button
                variant="destructive"
                size="sm"
                onClick={handleCancel}
                disabled={cancelling}
              >
                {cancelling ? "Cancelling…" : "Cancel Policy"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Weather History Chart */}
      {!loadingWeather && snapshots.length > 0 && (
        <WeatherHistoryChart
          snapshots={snapshots}
          thresholdMm={chartThreshold}
          thresholdLabel={chartThresholdLabel}
        />
      )}

      {/* Weather Condition Summary */}
      {!loadingWeather && (
        <WeatherConditionSummary
          snapshots={snapshots}
          droughtThreshold={policy.drought_threshold_mm}
          floodThreshold={policy.flood_threshold_mm}
        />
      )}
    </motion.div>
  );
}
