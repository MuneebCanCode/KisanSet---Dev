/**
 * Premium Calculator service for parametric weather insurance.
 * Computes insurance premiums based on coverage parameters, crop risk, and region risk.
 */

import {
  DROUGHT_BASE_RATE,
  FLOOD_BASE_RATE,
  COMBINED_BASE_RATE,
  CROP_RISK_FACTORS,
  DEFAULT_CROP_RISK_FACTOR,
  INSURANCE_MIN_PREMIUM_USDC,
  INSURANCE_MAX_PREMIUM_USDC,
} from "@kisanset/shared/constants.js";
import type { CoverageType } from "@kisanset/shared/types.js";

// ─── Interfaces ─────────────────────────────────────────────────────────────

export interface PremiumCalculationInput {
  coverage_type: CoverageType;
  coverage_days: number;
  payout_amount_usdc: number;
  crop_type: string;
  lat: number;
  lng: number;
}

export interface PremiumCalculationResult {
  premium_amount_usdc: number;
  base_rate: number;
  crop_risk_factor: number;
  region_risk_factor: number;
}

// ─── Premium Calculation ────────────────────────────────────────────────────

/**
 * Computes insurance premium using the formula:
 * premium = payout_amount × base_rate × crop_risk_factor × region_risk_factor × (coverage_days / 30)
 *
 * Clamps result to [0.50, 50.00] USDC, rounded to 2 decimal places.
 */
export function calculatePremium(input: PremiumCalculationInput): PremiumCalculationResult {
  const base_rate = getBaseRate(input.coverage_type);
  const crop_risk_factor = CROP_RISK_FACTORS[input.crop_type] ?? DEFAULT_CROP_RISK_FACTOR;
  const region_risk_factor = getRegionRiskFactor(input.lat, input.lng);

  let premium = input.payout_amount_usdc * base_rate * crop_risk_factor
    * region_risk_factor * (input.coverage_days / 30);

  // Round to 2 decimal places
  premium = Math.round(premium * 100) / 100;

  // Clamp to [MIN_PREMIUM, MAX_PREMIUM]
  premium = Math.max(INSURANCE_MIN_PREMIUM_USDC, Math.min(INSURANCE_MAX_PREMIUM_USDC, premium));

  return { premium_amount_usdc: premium, base_rate, crop_risk_factor, region_risk_factor };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Returns the base rate for a given coverage type.
 */
function getBaseRate(coverageType: CoverageType): number {
  switch (coverageType) {
    case "drought": return DROUGHT_BASE_RATE;
    case "flood": return FLOOD_BASE_RATE;
    case "both": return COMBINED_BASE_RATE;
  }
}

/**
 * Returns the region risk factor for a given GPS coordinate.
 * Default 1.0 when no specific risk zone data is available.
 */
function getRegionRiskFactor(_lat: number, _lng: number): number {
  return 1.0;
}
