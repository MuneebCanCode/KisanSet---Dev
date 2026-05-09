/**
 * Demo mode utilities.
 * When demo mode is active, the app bypasses Supabase auth and uses mock data.
 */

import type {
  InsurancePolicy,
  WeatherSnapshot,
  HarvestOffering,
  TokenPurchase,
} from "@/lib/types";

const DEMO_KEY = "kisanset_demo_mode";

export const DEMO_USER = {
  id: "demo-user-id-001",
  email: "demo@kisanset.app",
  app_metadata: {},
  user_metadata: { full_name: "Demo Farmer" },
  aud: "authenticated",
  created_at: new Date().toISOString(),
} as const;

export const DEMO_FARMER = {
  id: "demo-farmer-id-001",
  gmail_id: "demo@kisanset.app",
  full_name: "Demo Farmer",
  phone_number: "+92 300 0000000",
  kast_wallet_address: null,
  land_plots: [],
  profile_complete: false,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export function enableDemoMode(): void {
  if (typeof window !== "undefined") {
    sessionStorage.setItem(DEMO_KEY, "true");
  }
}

export function disableDemoMode(): void {
  if (typeof window !== "undefined") {
    sessionStorage.removeItem(DEMO_KEY);
  }
}

export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(DEMO_KEY) === "true";
}

// ─── Insurance Demo Data ────────────────────────────────────────────────────

const now = new Date();
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const daysFromNow = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

export const DEMO_PREMIUM_RESULT = {
  premium_amount_usdc: 12.5,
  base_rate: 0.05,
  crop_risk_factor: 1.0,
  region_risk_factor: 1.0,
} as const;

export const DEMO_INSURANCE_POLICY: InsurancePolicy = {
  id: "demo-policy-001",
  farmer_id: "demo-farmer-id-001",
  loan_id: null,
  land_plot_index: 0,
  coverage_type: "drought",
  coverage_days: 30,
  payout_amount_usdc: 250,
  premium_amount_usdc: 12.5,
  drought_threshold_mm: 20,
  flood_threshold_mm: null,
  status: "active",
  trigger_snapshot_id: null,
  trigger_details: null,
  payout_tx_signature: null,
  weather_region_id: "PK-PUN-N",
  error_details: null,
  idempotency_key: null,
  retry_count: 0,
  activated_at: daysAgo(5),
  triggered_at: null,
  paid_out_at: null,
  expires_at: daysFromNow(25),
  created_at: daysAgo(5),
  updated_at: daysAgo(5),
};

export const DEMO_INSURANCE_POLICIES: InsurancePolicy[] = [
  DEMO_INSURANCE_POLICY,
  {
    id: "demo-policy-002",
    farmer_id: "demo-farmer-id-001",
    loan_id: "demo-loan-001",
    land_plot_index: 0,
    coverage_type: "flood",
    coverage_days: 60,
    payout_amount_usdc: 100,
    premium_amount_usdc: 8.0,
    drought_threshold_mm: null,
    flood_threshold_mm: 200,
    status: "triggered",
    trigger_snapshot_id: "demo-snapshot-trigger",
    trigger_details: { cumulative_rainfall_mm: 245, threshold_mm: 200 },
    payout_tx_signature: "5xDemoTxSig123456789abcdefghijklmnopqrstuvwxyz",
    weather_region_id: "PK-SIN",
    error_details: null,
    idempotency_key: null,
    retry_count: 0,
    activated_at: daysAgo(40),
    triggered_at: daysAgo(2),
    paid_out_at: null,
    expires_at: daysFromNow(20),
    created_at: daysAgo(40),
    updated_at: daysAgo(2),
  },
  {
    id: "demo-policy-003",
    farmer_id: "demo-farmer-id-001",
    loan_id: null,
    land_plot_index: 0,
    coverage_type: "both",
    coverage_days: 90,
    payout_amount_usdc: 500,
    premium_amount_usdc: 48.0,
    drought_threshold_mm: 20,
    flood_threshold_mm: 200,
    status: "paid_out",
    trigger_snapshot_id: "demo-snapshot-paid",
    trigger_details: { cumulative_rainfall_mm: 8, threshold_mm: 20 },
    payout_tx_signature: "4yDemoPayoutSig987654321zyxwvutsrqponmlkjihgfed",
    weather_region_id: "PK-PUN-S",
    error_details: null,
    idempotency_key: null,
    retry_count: 0,
    activated_at: daysAgo(80),
    triggered_at: daysAgo(10),
    paid_out_at: daysAgo(10),
    expires_at: daysAgo(0),
    created_at: daysAgo(80),
    updated_at: daysAgo(10),
  },
  {
    id: "demo-policy-004",
    farmer_id: "demo-farmer-id-001",
    loan_id: null,
    land_plot_index: 0,
    coverage_type: "drought",
    coverage_days: 30,
    payout_amount_usdc: 50,
    premium_amount_usdc: 2.5,
    drought_threshold_mm: 20,
    flood_threshold_mm: null,
    status: "expired",
    trigger_snapshot_id: null,
    trigger_details: null,
    payout_tx_signature: null,
    weather_region_id: "PK-KPK",
    error_details: null,
    idempotency_key: null,
    retry_count: 0,
    activated_at: daysAgo(60),
    triggered_at: null,
    paid_out_at: null,
    expires_at: daysAgo(30),
    created_at: daysAgo(60),
    updated_at: daysAgo(30),
  },
];

/** 7 days of simulated rainfall data trending toward drought threshold */
export const DEMO_WEATHER_SNAPSHOTS: WeatherSnapshot[] = Array.from(
  { length: 56 },
  (_, i) => ({
    id: `demo-ws-${String(i).padStart(3, "0")}`,
    region_id: "PK-PUN-N",
    metric_type: "rainfall" as const,
    // Declining rainfall pattern: starts ~4mm, trends down to ~0.5mm per reading
    value: Math.max(0.1, 4 - i * 0.065 + Math.sin(i) * 0.3),
    confidence: 0.92,
    observation_timestamp: new Date(
      now.getTime() - (56 - i) * 3 * 3_600_000
    ).toISOString(),
    region_lat: 32.5,
    region_lng: 73.0,
    status: "valid" as const,
    source: "openweathermap",
    created_at: new Date(
      now.getTime() - (56 - i) * 3 * 3_600_000
    ).toISOString(),
  })
);

// ─── Harvest Tokenization Demo Data ─────────────────────────────────────────

export const DEMO_HARVEST_OFFERINGS: HarvestOffering[] = [
  {
    id: "demo-offering-001",
    farmer_id: "demo-farmer-id-001",
    verification_session_id: "demo-session-001",
    land_plot_index: 0,
    expected_yield_kg: 5000,
    estimated_price_per_kg_usdc: 0.5,
    tokenization_percentage: 20,
    total_token_supply: 1000,
    tokens_sold: 300,
    token_price_usdc: 0.5,
    token_mint_address: "DemoMint1111111111111111111111111111111111111",
    escrow_pda_address: "DemoEscrow11111111111111111111111111111111111",
    mint_tx_signature: "5xDemoMintTx1111111111111111111111111111111111",
    crop_type: "wheat",
    farmer_wallet_address: "DemoWallet1234567890abcdefghijklmnopqrstuvwx",
    expected_harvest_date: daysFromNow(60),
    platform_fee_bps: 200,
    status: "open",
    offering_opens_at: daysAgo(10),
    error_details: null,
    created_at: daysAgo(10),
    updated_at: daysAgo(2),
  },
  {
    id: "demo-offering-002",
    farmer_id: "demo-farmer-id-002",
    verification_session_id: "demo-session-002",
    land_plot_index: 0,
    expected_yield_kg: 8000,
    estimated_price_per_kg_usdc: 0.8,
    tokenization_percentage: 25,
    total_token_supply: 2000,
    tokens_sold: 1500,
    token_price_usdc: 0.8,
    token_mint_address: "DemoMint2222222222222222222222222222222222222",
    escrow_pda_address: "DemoEscrow22222222222222222222222222222222222",
    mint_tx_signature: "5xDemoMintTx2222222222222222222222222222222222",
    crop_type: "rice",
    farmer_wallet_address: "DemoWallet2222222222222222222222222222222222",
    expected_harvest_date: daysFromNow(45),
    platform_fee_bps: 200,
    status: "funded",
    offering_opens_at: daysAgo(20),
    error_details: null,
    created_at: daysAgo(20),
    updated_at: daysAgo(1),
  },
  {
    id: "demo-offering-003",
    farmer_id: "demo-farmer-id-003",
    verification_session_id: "demo-session-003",
    land_plot_index: 0,
    expected_yield_kg: 3000,
    estimated_price_per_kg_usdc: 1.2,
    tokenization_percentage: 30,
    total_token_supply: 500,
    tokens_sold: 500,
    token_price_usdc: 2.16,
    token_mint_address: "DemoMint3333333333333333333333333333333333333",
    escrow_pda_address: "DemoEscrow33333333333333333333333333333333333",
    mint_tx_signature: "5xDemoMintTx3333333333333333333333333333333333",
    crop_type: "cotton",
    farmer_wallet_address: "DemoWallet3333333333333333333333333333333333",
    expected_harvest_date: daysAgo(10),
    platform_fee_bps: 200,
    status: "settled",
    offering_opens_at: daysAgo(90),
    error_details: null,
    created_at: daysAgo(90),
    updated_at: daysAgo(5),
  },
  {
    id: "demo-offering-004",
    farmer_id: "demo-farmer-id-004",
    verification_session_id: "demo-session-004",
    land_plot_index: 0,
    expected_yield_kg: 6000,
    estimated_price_per_kg_usdc: 0.6,
    tokenization_percentage: 15,
    total_token_supply: 1500,
    tokens_sold: 500,
    token_price_usdc: 0.36,
    token_mint_address: "DemoMint4444444444444444444444444444444444444",
    escrow_pda_address: "DemoEscrow44444444444444444444444444444444444",
    mint_tx_signature: "5xDemoMintTx4444444444444444444444444444444444",
    crop_type: "sugarcane",
    farmer_wallet_address: "DemoWallet4444444444444444444444444444444444",
    expected_harvest_date: daysAgo(40),
    platform_fee_bps: 200,
    status: "expired",
    offering_opens_at: daysAgo(120),
    error_details: null,
    created_at: daysAgo(120),
    updated_at: daysAgo(9),
  },
];

export const DEMO_TOKEN_PURCHASES: (TokenPurchase & { offering?: HarvestOffering })[] = [
  {
    id: "demo-purchase-001",
    offering_id: "demo-offering-001",
    investor_id: "demo-farmer-id-001",
    token_quantity: 100,
    total_cost_usdc: 50,
    token_price_usdc: 0.5,
    idempotency_key: "demo-idem-001",
    purchase_expires_at: daysAgo(9),
    tx_signature: "5xDemoPurchaseTx111111111111111111111111111111",
    refund_tx_signature: null,
    status: "confirmed",
    confirmed_at: daysAgo(9),
    created_at: daysAgo(9),
    updated_at: daysAgo(9),
    offering: DEMO_HARVEST_OFFERINGS[0],
  },
  {
    id: "demo-purchase-002",
    offering_id: "demo-offering-002",
    investor_id: "demo-farmer-id-001",
    token_quantity: 200,
    total_cost_usdc: 160,
    token_price_usdc: 0.8,
    idempotency_key: "demo-idem-002",
    purchase_expires_at: daysAgo(18),
    tx_signature: "5xDemoPurchaseTx222222222222222222222222222222",
    refund_tx_signature: null,
    status: "confirmed",
    confirmed_at: daysAgo(18),
    created_at: daysAgo(18),
    updated_at: daysAgo(18),
    offering: DEMO_HARVEST_OFFERINGS[1],
  },
  {
    id: "demo-purchase-003",
    offering_id: "demo-offering-003",
    investor_id: "demo-farmer-id-001",
    token_quantity: 50,
    total_cost_usdc: 108,
    token_price_usdc: 2.16,
    idempotency_key: "demo-idem-003",
    purchase_expires_at: daysAgo(85),
    tx_signature: "5xDemoPurchaseTx333333333333333333333333333333",
    refund_tx_signature: null,
    status: "confirmed",
    confirmed_at: daysAgo(85),
    created_at: daysAgo(85),
    updated_at: daysAgo(5),
    offering: DEMO_HARVEST_OFFERINGS[2],
  },
  {
    id: "demo-purchase-004",
    offering_id: "demo-offering-004",
    investor_id: "demo-farmer-id-001",
    token_quantity: 150,
    total_cost_usdc: 54,
    token_price_usdc: 0.36,
    idempotency_key: "demo-idem-004",
    purchase_expires_at: daysAgo(110),
    tx_signature: "5xDemoPurchaseTx444444444444444444444444444444",
    refund_tx_signature: "5xDemoRefundTx4444444444444444444444444444444",
    status: "refunded",
    confirmed_at: daysAgo(110),
    created_at: daysAgo(110),
    updated_at: daysAgo(9),
    offering: DEMO_HARVEST_OFFERINGS[3],
  },
];

// ─── Agent Dashboard Demo Data ──────────────────────────────────────────────

export const DEMO_AGENT = {
  id: "demo-agent-001",
  gmail_id: "demo-agent@kisanset.app",
  full_name: "Ali Khan (Agent)",
  phone_number: "03001234567",
  cnic_number: "3520112345678",
  location_area: "Lahore, Punjab",
  agent_type: "shop_owner",
  status: "approved",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export const DEMO_AGENT_FARMERS = [
  {
    id: "demo-farmer-001",
    full_name: "Muhammad Aslam",
    phone_number: "03009876543",
    profile_complete: true,
    verification_count: 2,
    mapping_status: "active",
  },
  {
    id: "demo-farmer-002",
    full_name: "Fatima Bibi",
    phone_number: "03211234567",
    profile_complete: true,
    verification_count: 1,
    mapping_status: "active",
  },
  {
    id: "demo-farmer-003",
    full_name: "Hassan Ali",
    phone_number: "03451234567",
    profile_complete: false,
    verification_count: 0,
    mapping_status: "active",
  },
];

export const DEMO_COMMISSION_SUMMARY = {
  total_earned: 15.75,
  total_pending: 8.25,
  total_paid: 7.50,
  count_by_operation_type: {
    verification: 5,
    loan_disbursement: 3,
    insurance_purchase: 2,
    harvest_offering: 1,
    settlement: 1,
  },
};
