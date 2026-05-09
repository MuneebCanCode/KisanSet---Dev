"use client";

import { useCallback, useState } from "react";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { TokenPriceDisplay } from "@/components/dashboard/HarvestShared";
import { isDemoMode } from "@/lib/demo";
import { authFetch } from "@/lib/auth-fetch";
import {
  calculateTokenPrice,
  HARVEST_MIN_YIELD_KG,
  HARVEST_MAX_YIELD_KG,
  HARVEST_MIN_PRICE_PER_KG,
  HARVEST_MAX_PRICE_PER_KG,
  HARVEST_MIN_TOKENIZATION_PCT,
  HARVEST_MAX_TOKENIZATION_PCT,
  HARVEST_DEFAULT_TOKENIZATION_PCT,
  HARVEST_MIN_TOKEN_SUPPLY,
  HARVEST_MAX_TOKEN_SUPPLY,
  HARVEST_DEFAULT_TOKEN_SUPPLY,
} from "@kisanset/shared/constants";
import type { LandPlot } from "@/lib/types";

interface OfferingCreateFormProps {
  farmerId: string;
  landPlots: LandPlot[];
  /** Days since last verification, for warning display */
  verificationAgeDays?: number;
  onOfferingCreated?: () => void;
  onGoToVerification?: () => void;
}

/**
 * Offering creation form with all fields, validation,
 * real-time token price calculation, and VERIFICATION_EXPIRED handling.
 */
export default function OfferingCreateForm({
  farmerId,
  landPlots,
  verificationAgeDays,
  onOfferingCreated,
  onGoToVerification,
}: OfferingCreateFormProps) {
  const [landPlotIndex, setLandPlotIndex] = useState(0);
  const [expectedYieldKg, setExpectedYieldKg] = useState(1000);
  const [estimatedPricePerKg, setEstimatedPricePerKg] = useState(1.0);
  const [tokenizationPct, setTokenizationPct] = useState(HARVEST_DEFAULT_TOKENIZATION_PCT);
  const [totalTokenSupply, setTotalTokenSupply] = useState(HARVEST_DEFAULT_TOKEN_SUPPLY);
  const [expectedHarvestDate, setExpectedHarvestDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [verificationExpired, setVerificationExpired] = useState(false);

  // Real-time token price calculation
  const tokenPrice = calculateTokenPrice(
    expectedYieldKg,
    estimatedPricePerKg,
    tokenizationPct,
    totalTokenSupply,
  );
  const totalOfferingValue = tokenPrice * totalTokenSupply;
  const retainedPct = 100 - tokenizationPct;

  // Date range: 30-365 days from today
  const minDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];
  const maxDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];

  const isVerificationWarning =
    verificationAgeDays != null && verificationAgeDays >= 25;

  const handleSubmit = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    setVerificationExpired(false);

    try {
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 2000));
        setSuccess(true);
        onOfferingCreated?.();
        return;
      }

      const res = await authFetch("/api/harvest/create", {
        method: "POST",
        body: JSON.stringify({
          land_plot_index: landPlotIndex,
          expected_yield_kg: expectedYieldKg,
          estimated_price_per_kg_usdc: estimatedPricePerKg,
          tokenization_percentage: tokenizationPct,
          total_token_supply: totalTokenSupply,
          expected_harvest_date: expectedHarvestDate,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body.code === "VERIFICATION_EXPIRED") {
          setVerificationExpired(true);
          throw new Error(
            "Your crop verification has expired. Verification sessions are valid for 30 days. Please complete a new crop verification scan before creating a harvest offering.",
          );
        }
        throw new Error(body.error ?? `Creation failed (${res.status})`);
      }

      setSuccess(true);
      onOfferingCreated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred");
    } finally {
      setSubmitting(false);
    }
  }, [
    landPlotIndex,
    expectedYieldKg,
    estimatedPricePerKg,
    tokenizationPct,
    totalTokenSupply,
    expectedHarvestDate,
    onOfferingCreated,
  ]);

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
            Offering Created Successfully
          </p>
          <p className="text-sm text-gray-400">
            Your harvest offering is now live on the marketplace.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSuccess(false);
              onOfferingCreated?.();
            }}
            className="border-white/10 text-gray-300"
          >
            Create Another
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader>
        <CardTitle className="text-white">Tokenize Harvest</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Verification warning */}
        {isVerificationWarning && (
          <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-3">
            <p className="text-sm text-yellow-400">
              Your verification expires in{" "}
              {30 - (verificationAgeDays ?? 0)} days. Create your offering soon.
            </p>
          </div>
        )}

        {/* Land plot selector */}
        {landPlots.length > 0 && (
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-300">Land Plot</label>
            <select
              value={landPlotIndex}
              onChange={(e) => setLandPlotIndex(Number(e.target.value))}
              className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
              aria-label="Select land plot"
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

        {/* Expected yield */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">
            Expected Yield (kg)
          </label>
          <Input
            type="number"
            min={HARVEST_MIN_YIELD_KG}
            max={HARVEST_MAX_YIELD_KG}
            value={expectedYieldKg}
            onChange={(e) => setExpectedYieldKg(Number(e.target.value) || 0)}
            className="border-white/10 bg-white/5 text-white"
            aria-label="Expected yield in kilograms"
          />
        </div>

        {/* Estimated price per kg */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">
            Estimated Price per kg (USDC)
          </label>
          <Input
            type="number"
            min={HARVEST_MIN_PRICE_PER_KG}
            max={HARVEST_MAX_PRICE_PER_KG}
            step={0.01}
            value={estimatedPricePerKg}
            onChange={(e) => setEstimatedPricePerKg(Number(e.target.value) || 0)}
            className="border-white/10 bg-white/5 text-white"
            aria-label="Estimated price per kilogram in USDC"
          />
        </div>

        {/* Tokenization percentage slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium text-gray-300">
              Tokenization Percentage
            </label>
            <span className="text-sm font-medium text-white">{tokenizationPct}%</span>
          </div>
          <Slider
            min={HARVEST_MIN_TOKENIZATION_PCT}
            max={HARVEST_MAX_TOKENIZATION_PCT}
            value={[tokenizationPct]}
            onValueChange={(value) => {
              const vals = Array.isArray(value) ? value : [value];
              setTokenizationPct(vals[0]);
            }}
          />
          <p className="text-xs text-gray-500">
            You retain {retainedPct}% of your harvest yield
          </p>
        </div>

        {/* Total token supply */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">
            Total Token Supply
          </label>
          <Input
            type="number"
            min={HARVEST_MIN_TOKEN_SUPPLY}
            max={HARVEST_MAX_TOKEN_SUPPLY}
            value={totalTokenSupply}
            onChange={(e) => setTotalTokenSupply(Number(e.target.value) || HARVEST_DEFAULT_TOKEN_SUPPLY)}
            className="border-white/10 bg-white/5 text-white"
            aria-label="Total number of tokens to mint"
          />
        </div>

        {/* Expected harvest date */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-300">
            Expected Harvest Date
          </label>
          <Input
            type="date"
            min={minDate}
            max={maxDate}
            value={expectedHarvestDate}
            onChange={(e) => setExpectedHarvestDate(e.target.value)}
            className="border-white/10 bg-white/5 text-white"
            aria-label="Expected harvest date"
          />
        </div>

        {/* Token price preview */}
        <div className="rounded-lg border border-white/10 bg-white/5 p-4 space-y-3">
          <h4 className="text-sm font-medium text-white">Offering Preview</h4>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-gray-500">Token Price</p>
              <TokenPriceDisplay priceUsdc={tokenPrice} />
            </div>
            <div>
              <p className="text-xs text-gray-500">Total Offering Value</p>
              <p className="text-sm font-medium text-white">
                {totalOfferingValue.toFixed(4)} USDC
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Retained Yield</p>
              <p className="text-sm font-medium text-white">{retainedPct}%</p>
            </div>
          </div>
          <p className="text-xs text-gray-500 italic">
            Token price reflects estimated yield value. Actual returns may be
            higher or lower based on harvest results.
          </p>
        </div>

        {/* Error display */}
        {error && (
          <div className="space-y-2">
            <p className="text-sm text-red-400" role="alert">
              {error}
            </p>
            {verificationExpired && onGoToVerification && (
              <Button
                onClick={onGoToVerification}
                className="w-full bg-solana-purple text-white hover:bg-solana-purple/80"
                size="lg"
              >
                Go to Verification
              </Button>
            )}
          </div>
        )}

        {/* Submit button */}
        <Button
          onClick={handleSubmit}
          disabled={
            submitting ||
            !expectedHarvestDate ||
            expectedYieldKg < HARVEST_MIN_YIELD_KG ||
            expectedYieldKg > HARVEST_MAX_YIELD_KG ||
            estimatedPricePerKg < HARVEST_MIN_PRICE_PER_KG ||
            estimatedPricePerKg > HARVEST_MAX_PRICE_PER_KG ||
            totalTokenSupply < HARVEST_MIN_TOKEN_SUPPLY ||
            totalTokenSupply > HARVEST_MAX_TOKEN_SUPPLY
          }
          className={`w-full ${
            isVerificationWarning
              ? "bg-yellow-600 text-white hover:bg-yellow-700 opacity-80"
              : "bg-emerald text-white hover:bg-emerald-dark"
          } disabled:opacity-50`}
          size="lg"
        >
          {submitting ? (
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
              Creating Offering…
            </span>
          ) : (
            "Create Offering"
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
