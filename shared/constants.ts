// Loan amount range in human-readable USDC
export const LOAN_MIN_USDC = 10;
export const LOAN_MAX_USDC = 500;

// USDC base unit multiplier (1 USDC = 1,000,000 base units)
export const USDC_BASE_UNIT_MULTIPLIER = 1_000_000;

// On-chain loan amount range in USDC base units
export const LOAN_MIN_BASE_UNITS = LOAN_MIN_USDC * USDC_BASE_UNIT_MULTIPLIER; // 10_000_000
export const LOAN_MAX_BASE_UNITS = LOAN_MAX_USDC * USDC_BASE_UNIT_MULTIPLIER; // 500_000_000

// Verification session expiry duration in milliseconds (10 minutes)
export const SESSION_EXPIRY_MS = 10 * 60 * 1000;

// Loan status polling interval in milliseconds (3 seconds)
export const POLLING_INTERVAL_MS = 3_000;

// Maximum number of polling attempts before timeout (~3 minutes)
export const MAX_POLL_ATTEMPTS = 60;

// AI crop analysis confidence threshold for a "pass" result
export const VERIFICATION_CONFIDENCE_THRESHOLD = 0.7;

// AI crop analysis low confidence flag threshold
export const LOW_CONFIDENCE_THRESHOLD = 0.5;

// Default loan repayment period in days
export const DEFAULT_LOAN_REPAYMENT_DAYS = 30;

/**
 * Convert human-readable USDC amount to base units.
 */
export function usdcToBaseUnits(usdc: number): number {
  return Math.round(usdc * USDC_BASE_UNIT_MULTIPLIER);
}

/**
 * Convert USDC base units to human-readable amount.
 */
export function baseUnitsToUsdc(baseUnits: number): number {
  return baseUnits / USDC_BASE_UNIT_MULTIPLIER;
}

import type { WeatherRegion } from "./types";

// ─── Insurance Constants ────────────────────────────────────────────────────

// Insurance payout range (human-readable USDC)
export const INSURANCE_MIN_PAYOUT_USDC = 10;
export const INSURANCE_MAX_PAYOUT_USDC = 500;

// Insurance premium range (human-readable USDC)
export const INSURANCE_MIN_PREMIUM_USDC = 0.50;
export const INSURANCE_MAX_PREMIUM_USDC = 50;

// Base rates by coverage type
export const DROUGHT_BASE_RATE = 0.05;
export const FLOOD_BASE_RATE = 0.04;
export const COMBINED_BASE_RATE = 0.08;

// Default trigger thresholds (mm)
export const DEFAULT_DROUGHT_THRESHOLD_MM = 20;
export const DEFAULT_FLOOD_THRESHOLD_MM = 200;

// Coverage period options (days)
export const COVERAGE_PERIOD_OPTIONS = [30, 60, 90] as const;

// Oracle staleness threshold (60 minutes in ms)
// Used by backend Weather_Oracle_Service to mark OpenWeatherMap readings as stale
export const ORACLE_STALENESS_THRESHOLD_MS = 3_600_000;

// Trigger evaluation interval (hours)
export const TRIGGER_EVALUATION_INTERVAL_HOURS = 6;

// On-chain timestamp validation window (8 hours in seconds)
// Used by TriggerPayout instruction — distinct from ORACLE_STALENESS_THRESHOLD_MS
export const ONCHAIN_TIMESTAMP_VALIDATION_WINDOW_SECONDS = 28_800;

// Weather fetch interval (hours)
export const WEATHER_FETCH_INTERVAL_HOURS = 3;

// Low insurance pool balance threshold (USDC)
export const LOW_INSURANCE_POOL_THRESHOLD_USDC = 500;

// Standardized retry configurations
export const RETRY_CONFIG = {
  attempts: 3,
  baseDelayMs: 5_000,
  multiplier: 2,
} as const;

export const PAYOUT_RETRY_CONFIG = {
  attempts: 3,
  baseDelayMs: 10_000,
  multiplier: 2,
} as const;

// Crop risk factors for premium calculation
export const CROP_RISK_FACTORS: Record<string, number> = {
  wheat: 1.0,
  rice: 1.2,
  cotton: 1.1,
  sugarcane: 0.9,
  maize: 1.0,
};
export const DEFAULT_CROP_RISK_FACTOR = 1.15;

// Weather regions — major agricultural areas of Pakistan
export const WEATHER_REGIONS: WeatherRegion[] = [
  {
    region_id: "PK-PUN-N",
    display_name: "Punjab North",
    bounding_box: { north: 33.5, south: 31.5, east: 74.5, west: 71.5 },
    representative_coords: { lat: 32.5, lng: 73.0 },
  },
  {
    region_id: "PK-PUN-S",
    display_name: "Punjab South",
    bounding_box: { north: 31.5, south: 28.5, east: 73.0, west: 69.5 },
    representative_coords: { lat: 30.0, lng: 71.25 },
  },
  {
    region_id: "PK-SIN",
    display_name: "Sindh",
    bounding_box: { north: 28.5, south: 24.0, east: 70.0, west: 66.5 },
    representative_coords: { lat: 26.25, lng: 68.25 },
  },
  {
    region_id: "PK-KPK",
    display_name: "Khyber Pakhtunkhwa",
    bounding_box: { north: 36.0, south: 33.5, east: 73.0, west: 70.0 },
    representative_coords: { lat: 34.75, lng: 71.5 },
  },
  {
    region_id: "PK-BAL",
    display_name: "Balochistan",
    bounding_box: { north: 31.5, south: 25.0, east: 70.0, west: 61.0 },
    representative_coords: { lat: 28.25, lng: 65.5 },
  },
];

// ─── Harvest Tokenization Constants ────────────────────────────────────────

// Offering parameter ranges
export const HARVEST_MIN_YIELD_KG = 10;
export const HARVEST_MAX_YIELD_KG = 100_000;
export const HARVEST_MIN_PRICE_PER_KG = 0.01;
export const HARVEST_MAX_PRICE_PER_KG = 100.00;
export const HARVEST_MIN_TOKENIZATION_PCT = 1;
export const HARVEST_MAX_TOKENIZATION_PCT = 50;
export const HARVEST_MIN_TOKEN_SUPPLY = 10;
export const HARVEST_MAX_TOKEN_SUPPLY = 100_000;
export const HARVEST_DEFAULT_TOKEN_SUPPLY = 1_000;
export const HARVEST_DEFAULT_TOKENIZATION_PCT = 20;

// Platform fee configuration (basis points)
export const HARVEST_DEFAULT_PLATFORM_FEE_BPS = 200;  // 2%
export const HARVEST_MIN_PLATFORM_FEE_BPS = 0;
export const HARVEST_MAX_PLATFORM_FEE_BPS = 1_000;    // 10%

// Business rules
export const HARVEST_MAX_CONCURRENT_OFFERINGS = 3;
export const HARVEST_SETTLEMENT_WINDOW_DAYS = 30;
export const HARVEST_MIN_REVENUE_THRESHOLD_PCT = 10;
export const HARVEST_MAX_INVESTMENT_PER_INVESTOR_USDC = 10_000;
export const HARVEST_FUNDING_THRESHOLD_PCT = 50;

// Batch processing
export const HARVEST_MAX_INVESTORS_PER_BATCH = 6;
export const HARVEST_PURCHASE_EXPIRY_MINUTES = 5;
export const HARVEST_MAX_PENDING_PURCHASES_GLOBAL = 3;
export const HARVEST_MAX_PENDING_PURCHASES_PER_OFFERING = 1;

// Retry configuration
export const HARVEST_SETTLEMENT_RETRY_CONFIG = {
  attempts: 3,
  baseDelayMs: 10_000,
  multiplier: 2,
} as const;

// Verification expiry for offering creation (30 days in ms)
export const HARVEST_VERIFICATION_EXPIRY_MS = 30 * 24 * 60 * 60 * 1_000;

// Verification warning threshold (25 days in ms)
export const HARVEST_VERIFICATION_WARNING_MS = 25 * 24 * 60 * 60 * 1_000;

/**
 * Computes the token price for a harvest offering.
 * token_price = (expected_yield_kg × estimated_price_per_kg × tokenization_percentage / 100) / total_token_supply
 * Rounded to 4 decimal places.
 */
export function calculateTokenPrice(
  expectedYieldKg: number,
  estimatedPricePerKg: number,
  tokenizationPercentage: number,
  totalTokenSupply: number,
): number {
  const rawPrice = (expectedYieldKg * estimatedPricePerKg * tokenizationPercentage / 100) / totalTokenSupply;
  return Math.round(rawPrice * 10_000) / 10_000;
}

/**
 * Computes the profit distribution for a settled offering.
 * Accepts total_revenue and tokenization_percentage (matching Requirement 14 AC 4),
 * computes farmer_deposit internally, then distributes proportionally to investors.
 * Each investor receives: (farmer_deposit - platform_fee) × (investor_tokens / total_tokens_purchased)
 * Platform fee = farmer_deposit × (platform_fee_bps / 10000)
 */
export function calculateProfitDistribution(
  totalRevenueUsdc: number,
  tokenizationPercentage: number,
  platformFeeBps: number,
  investors: Array<{ investor_id: string; tokens_purchased: number }>,
): { distributions: Array<{ investor_id: string; share_usdc: number }>; platform_fee_usdc: number } {
  const farmerDepositUsdc = Math.round(totalRevenueUsdc * tokenizationPercentage / 100 * 10_000) / 10_000;
  const platformFeeUsdc = Math.round(farmerDepositUsdc * platformFeeBps / 10_000 * 10_000) / 10_000;
  const distributableUsdc = farmerDepositUsdc - platformFeeUsdc;
  const totalTokensPurchased = investors.reduce((sum, inv) => sum + inv.tokens_purchased, 0);

  const distributions = investors.map((inv) => ({
    investor_id: inv.investor_id,
    share_usdc: Math.round(distributableUsdc * inv.tokens_purchased / totalTokensPurchased * 10_000) / 10_000,
  }));

  return { distributions, platform_fee_usdc: platformFeeUsdc };
}
