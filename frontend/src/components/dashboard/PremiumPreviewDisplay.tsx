"use client";

import { useEffect, useRef, useState } from "react";
import { isDemoMode, DEMO_PREMIUM_RESULT } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import { Skeleton } from "@/components/ui/skeleton";
import type { InsuranceConfig } from "@/components/dashboard/InsuranceConfigOptions";

export interface PremiumResult {
  premium_amount_usdc: number;
  base_rate: number;
  crop_risk_factor: number;
  region_risk_factor: number;
}

interface PremiumPreviewDisplayProps {
  config: InsuranceConfig;
  landPlotIndex: number;
  /** Called when premium is calculated (or null on error) */
  onPremiumChange?: (result: PremiumResult | null) => void;
}

/**
 * Debounced premium calculation display.
 * Calls POST /api/insurance/calculate-premium on config change (500ms debounce).
 * In demo mode, returns deterministic mock result.
 */
export default function PremiumPreviewDisplay({
  config,
  landPlotIndex,
  onPremiumChange,
}: PremiumPreviewDisplayProps) {
  const [result, setResult] = useState<PremiumResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (abortRef.current) abortRef.current.abort();

    timerRef.current = setTimeout(() => {
      // Demo mode: return mock result
      if (isDemoMode()) {
        const demoResult: PremiumResult = {
          ...DEMO_PREMIUM_RESULT,
          // Scale premium proportionally to payout and days
          premium_amount_usdc: Math.max(
            0.5,
            Math.min(
              50,
              Math.round(
                config.payoutAmountUsdc *
                  DEMO_PREMIUM_RESULT.base_rate *
                  (config.coverageDays / 30) *
                  100
              ) / 100
            )
          ),
        };
        setResult(demoResult);
        setError(null);
        setLoading(false);
        onPremiumChange?.(demoResult);
        return;
      }

      // Real API call
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);

      authFetch("/api/insurance/calculate-premium", {
        method: "POST",
        body: JSON.stringify({
          coverage_type: config.coverageType,
          coverage_days: config.coverageDays,
          payout_amount_usdc: config.payoutAmountUsdc,
          land_plot_index: landPlotIndex,
        }),
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.error ?? `Failed (${res.status})`);
          }
          return res.json();
        })
        .then((data: PremiumResult) => {
          setResult(data);
          setError(null);
          onPremiumChange?.(data);
        })
        .catch((err) => {
          if (err.name === "AbortError") return;
          setError(err.message ?? "Failed to calculate premium");
          setResult(null);
          onPremiumChange?.(null);
        })
        .finally(() => setLoading(false));
    }, 500);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [config.coverageType, config.coverageDays, config.payoutAmountUsdc, landPlotIndex]);

  if (loading) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/5 p-4 space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-3 w-48" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-500/20 bg-red-500/5 p-4">
        <p className="text-sm text-red-400">{error}</p>
      </div>
    );
  }

  if (!result) return null;

  return (
    <div className="rounded-lg border border-white/10 bg-white/5 p-4 space-y-3">
      <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">
        Estimated Premium
      </p>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold text-emerald">
          {result.premium_amount_usdc.toFixed(2)}
        </span>
        <span className="text-sm text-gray-400">USDC</span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs text-gray-500">
        <div>
          <p>Base Rate</p>
          <p className="text-gray-300">{(result.base_rate * 100).toFixed(1)}%</p>
        </div>
        <div>
          <p>Crop Risk</p>
          <p className="text-gray-300">{result.crop_risk_factor.toFixed(2)}×</p>
        </div>
        <div>
          <p>Region Risk</p>
          <p className="text-gray-300">{result.region_risk_factor.toFixed(2)}×</p>
        </div>
      </div>
    </div>
  );
}
